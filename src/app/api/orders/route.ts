/**
 * GET /api/orders — список заказов текущего пользователя
 * POST /api/orders — создать заказ
 *
 * POST-логика:
 *   1. Проверка аутентификации и anti-fraud (≤5 заказов/час с IP)
 *   2. Если isCorporate=true — проверка организации через DaData
 *   3. Валидация items (quantity 1-999, productId существует и ОПУБЛИКОВАН —
 *      G6-b; невалидные позиции → 422 со списком, не молчаливый skip)
 *   4. Расчёт itemsTotal на основе цены товара из БД
 *   5. Валидация deliveryCost (0-5000 ₽)
 *   6. Получение confectionerId из первого товара + снапшот тарифа
 *   7. Серверная валидация промокода (validatePromoCode)
 *   8. Списание бонусов (redeemPoints с проверкой баланса)
 *   9. Создание заказа в БД + order_items (компенсирующий delete при сбое — G6-d)
 *  10. Промокод: applyPromoCodeToOrder — атомарный инкремент + журнал
 *      promo_code_usages (единый механизм с checkout — G6-e)
 *  11. Уведомления: ORDER_CREATED покупателю, NEW_MESSAGE кондитеру
 *  12. Создание chat-комнаты для заказа (ensureOrderChatRoom)
 *  13. Telegram notifyNewOrder
 *  14. Яндекс Метрика trackEventServer
 *  15. Email sendTemplateEmail
 *
 * Auth: AUTHENTICATED (все роли могут создавать заказы)
 * Anti-fraud: 5 заказов в час с IP (через @/lib/anti-fraud)
 *
 * Соответствует таблицам:
 *  - orders (создание заказа)
 *  - order_items (позиции заказа)
 *  - confectioners (снапшот тарифа)
 *  - products (получение цены товара)
 *  - promo_codes (валидация; инкремент used_count — через applyPromoCodeToOrder)
 *  - loyalty_transactions (списание бонусов)
 *  - notifications (ORDER_CREATED, NEW_MESSAGE)
 *  - через @/lib/chat-automation: ensureOrderChatRoom
 *  - через @/lib/telegram-bot: notifyNewOrder
 *  - через @/lib/email: sendTemplateEmail
 *  - через @/lib/yandex-metrika: trackEventServer
 */
import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/auth";
import { safeJsonBody, HttpError, handleRouteError } from "@/lib/http-helpers";
import { emitEvent } from "@/lib/n8n";
import { recordEvent } from "@/lib/ops/events";
import { resolveConfectionerTariff } from "@/lib/confectioner-tariff";
import { MAX_DELIVERY_COST_RUB } from "@/lib/finance";
import { extractIdempotencyKey } from "@/lib/promo-codes";

export const runtime = "nodejs";

interface OrderItemInput {
  productId: string;
  quantity: number;
  customization?: Record<string, unknown> | null;
}

interface OrderItemRecord {
  product_id: string;
  title: string;
  image: string;
  price: number;
  quantity: number;
  customization: Record<string, unknown> | null;
}

// Ставки тарифов/дефолт комиссии — единый источник в src/lib/confectioner-tariff.ts
// (раньше карта TARIFF_RATES дублировалась здесь; значения не менялись:
// START 0.15, PROFI 0.10, PREMIUM 0.05, BASIC 0.15, BUSINESS 0.08, fallback 0.15).

/**
 * Идемпотентность POST /api/orders (Gate 20 G6-a) — паттерн checkout (P1-A6 + 0060):
 *   • клиентский Idempotency-Key (заголовок, 8..100 символов) — TTL 15 минут;
 *   • БЕЗ ключа — авто-ключ из отпечатка корзины (items + адрес + дата): дедуп
 *     двойного клика в окне 60 секунд (минутный бакет в ключе);
 *   • уникальный индекс 0060 uq_orders_idempotency (user_id, metadata->>'idempotency_key')
 *     закрывает гонку двух параллельных POST: 23505 у проигравшего →
 *     race-resolution (поиск победителя в JS — JSON-arrow фильтры в локальном
 *     PostgREST-шим не поддерживаются) → повтор существующего заказа, не два.
 */
const IDEMPOTENCY_TTL_MINUTES = 15;
const AUTO_DEDUP_WINDOW_MS = 60_000;

interface ReplayableOrderRow {
  id: string;
  number: string;
  status: string;
  total: number;
  bonus_points_redeemed?: number | null;
  promo_code_applied?: string | null;
  metadata?: Record<string, unknown> | null;
  created_at?: string;
}

/** Стабильный отпечаток содержимого заказа: позиции (сортированные) + адрес/дата/время. */
function computeOrderFingerprint(
  items: OrderItemInput[],
  deliveryAddress: unknown,
  deliveryDate: unknown,
  deliveryTime: unknown
): string {
  const normalizedItems = (Array.isArray(items) ? items : [])
    .map((item) => ({
      p: typeof item?.productId === "string" ? item.productId : "",
      q: Number(item?.quantity) || 0,
    }))
    .sort((a, b) => (a.p < b.p ? -1 : a.p > b.p ? 1 : 0));
  return JSON.stringify({
    items: normalizedItems,
    addr: typeof deliveryAddress === "string" ? deliveryAddress.trim() : null,
    date: typeof deliveryDate === "string" ? deliveryDate : null,
    time: typeof deliveryTime === "string" ? deliveryTime : null,
  });
}

/** Авто-ключ дедупа без клиентского ключа: sha256(отпечаток) + минутный бакет. */
function deriveAutoIdempotencyKey(fingerprint: string): string {
  const hash = createHash("sha256").update(fingerprint).digest("hex").slice(0, 24);
  const minuteBucket = Math.floor(Date.now() / AUTO_DEDUP_WINDOW_MS);
  return `auto-${hash}-${minuteBucket}`;
}

/**
 * Найти существующий заказ, который можно вернуть как повтор POST.
 * Клиентский ключ — parity с checkout: любой статус в пределах TTL.
 * Авто-ключ — только живые (PENDING) заказы в 60-секундном окне: повтор
 * отменённого/завершённого заказа дедупом не считается.
 */
async function findReplayableOrder(
  userId: string,
  activeKey: string,
  isClientKey: boolean
): Promise<ReplayableOrderRow | null> {
  const since = new Date(Date.now() - IDEMPOTENCY_TTL_MINUTES * 60_000).toISOString();
  const { data: recent, error } = await supabaseAdmin
    .from("orders")
    .select(
      "id, number, status, total, bonus_points_redeemed, promo_code_applied, metadata, created_at"
    )
    .eq("user_id", userId)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error || !recent) return null; // идемпотентность best-effort — не блокирует создание
  return (
    (recent as ReplayableOrderRow[]).find((o) => {
      const meta = o.metadata as { idempotency_key?: unknown } | null;
      if (!meta || meta.idempotency_key !== activeKey) return false;
      if (isClientKey) return true;
      if (o.status !== "PENDING") return false;
      const createdAt = o.created_at ? new Date(o.created_at).getTime() : 0;
      return createdAt >= Date.now() - AUTO_DEDUP_WINDOW_MS;
    }) ?? null
  );
}

/** Ответ на повторный POST с тем же ключом: существующий заказ, без создания нового. */
function buildOrderReplay(existing: ReplayableOrderRow): Record<string, unknown> {
  const meta = (existing.metadata ?? null) as { items_count?: unknown } | null;
  return {
    order: {
      id: existing.id,
      number: existing.number,
      status: existing.status,
      total: existing.total,
      items_count: typeof meta?.items_count === "number" ? meta.items_count : null,
      bonus_points_redeemed: existing.bonus_points_redeemed ?? 0,
      promo_code_applied: existing.promo_code_applied ?? null,
    },
    idempotentReplay: true,
  };
}

/**
 * GET /api/orders — список заказов текущего пользователя.
 * Поддерживает фильтр ?status=PENDING|CONFIRMED|...
 *
 * Локальный runtime: embed confectioner:confectioners(...) убран — между
 * orders и confectioners нет FK (и в 0017 camelCase-колонки). Информация о
 * кондитере дозагружается вторым простым запросом (safe enrich, см. ниже).
 * CONFECTIONER/ADMIN видят также заказы, назначенные им (confectioner_id).
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json(
        { error: "Не авторизован" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");

    const roles = (user.roles as string[]) || [];
    const isPerformer =
      roles.includes("CONFECTIONER") ||
      roles.includes("ADMIN") ||
      roles.includes("SUPER_ADMIN");

    let query = supabaseAdmin
      .from("orders")
      .select(
        `
        id, number, status, total, delivery_address, delivery_date,
        delivery_time, delivery_cost, payment_method, payment_status,
        comment, confectioner_id, user_id, created_at
      `
      );

    if (isPerformer) {
      // Свои заказы как покупателя + назначенные как кондитеру
      query = query.or(
        `user_id.eq.${user.userId},confectioner_id.eq.${user.userId}`
      );
    } else {
      query = query.eq("user_id", user.userId);
    }

    query = query.order("created_at", { ascending: false });

    if (status) {
      query = query.eq("status", status);
    }

    const { data: orders, error } = await query;

    if (error) {
      console.error("[orders] GET query error:", error.message);
      return NextResponse.json(
        { error: "Database query failed" },
        { status: 500 }
      );
    }

    // Получить items для каждого заказа (отдельный запрос для производительности)
    const orderIds = (orders || []).map((o: any) => o.id);
    let itemsByOrder = new Map<string, any[]>();
    if (orderIds.length > 0) {
      // checkout пишет product_title/product_image/unit_price, /api/orders POST —
      // title/image/price; берём оба набора и сводим (колонки-дубли в 0017).
      const { data: items } = await supabaseAdmin
        .from("order_items")
        .select(
          "id, order_id, product_id, title, image, price, product_title, product_image, unit_price, quantity, customization"
        )
        .in("order_id", orderIds);
      for (const raw of items || []) {
        const item = {
          ...raw,
          title: raw.title || raw.product_title || null,
          image: raw.image || raw.product_image || null,
          price:
            Number(raw.price) > 0
              ? Number(raw.price)
              : Number(raw.unit_price ?? 0),
        };
        const arr = itemsByOrder.get(item.order_id) || [];
        arr.push(item);
        itemsByOrder.set(item.order_id, arr);
      }
    }

    // Safe enrich: инфо о кондитере вторым запросом (без FK/embed).
    // confectioners.id — text ('c0'), orders.confectioner_id — uuid пользователя,
    // поэтому маппинг по "userId"; фолбэк — по id. Ошибка обогащения не роняет список.
    const confIds = Array.from(
      new Set(
        (orders || [])
          .map((o: any) => o.confectioner_id)
          .filter((v: unknown): v is string => typeof v === "string" && v.length > 0)
      )
    );
    const confByKey = new Map<string, { business_name: string | null; avatar: string | null }>();
    if (confIds.length > 0) {
      let rows: any[] | null = null;
      try {
        const byUser = await supabaseAdmin
          .from("confectioners")
          .select("userId, businessName, avatar")
          .in("userId", confIds);
        if (!byUser.error) rows = (byUser.data as any[]) || null;
      } catch {
        rows = null;
      }
      if (!rows) {
        // Фолбэк: старые сиды, где orders.confectioner_id совпадает с confectioners.id
        try {
          const byId = await supabaseAdmin
            .from("confectioners")
            .select("id, businessName, avatar")
            .in("id", confIds);
          if (!byId.error) rows = (byId.data as any[]) || null;
        } catch {
          rows = null;
        }
      }
      for (const r of rows || []) {
        const info = {
          business_name: (r.businessName as string) || null,
          avatar: (r.avatar as string) || null,
        };
        if (r.userId) confByKey.set(r.userId, info);
        if (r.id) confByKey.set(r.id, info);
      }
    }

    // Этап 10 §A3: имя покупателя для кондитерского скоупа (раньше UI показывал
    // пустую строку — contact через чат не очевиден). Отдаём только имя профиля,
    // без email/телефона — в пределах допустимой информации о покупателе.
    // Safe enrich: ошибка не роняет список.
    const customerIds = Array.from(
      new Set(
        (orders || [])
          .map((o: any) => o.user_id)
          .filter((v: unknown): v is string => typeof v === "string" && v.length > 0)
      )
    );
    const customerNames = new Map<string, string>();
    if (customerIds.length > 0) {
      try {
        const { data: profiles } = await supabaseAdmin
          .from("profiles")
          .select("id, name")
          .in("id", customerIds);
        for (const p of profiles || []) {
          customerNames.set((p as any).id, ((p as any).name as string) || "");
        }
      } catch {
        // фолбэк ниже оставит пустую строку — список заказов не блокируем
      }
    }

    const result = (orders || []).map((o: any) => ({
      ...o,
      confectioner: o.confectioner_id ? confByKey.get(o.confectioner_id) || null : null,
      customer_name: customerNames.get(o.user_id) || "",
      items: itemsByOrder.get(o.id) || [],
    }));

    return NextResponse.json({ orders: result });
  } catch (error: any) {
    console.error("GET /api/orders error:", error?.message);
    return NextResponse.json(
      { error: "Внутренняя ошибка сервера" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/orders — создать заказ.
 *
 * Тело запроса:
 *  {
 *    "items": [{ "productId": "...", "quantity": 2, "customization": {...} }, ...],
 *    "deliveryAddress": "г. Москва, ...",
 *    "deliveryDate": "2026-09-15",
 *    "deliveryTime": "10:00-12:00",
 *    "deliveryCost": 350,
 *    "paymentMethod": "card",
 *    "comment": "Позвонить за час",
 *    "promoCode": "DISCOUNT10",
 *    "bonusPointsToRedeem": 100,
 *    "isCorporate": false
 *  }
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json(
        { error: "Не авторизован" },
        { status: 401 }
      );
    }

    const body = (await safeJsonBody<Record<string, unknown>>(request)).data;
    const {
      items,
      deliveryAddress,
      deliveryDate,
      deliveryTime,
      deliveryCost,
      paymentMethod,
      comment,
      promoCode: promoCodeInput,
      bonusPointsToRedeem,
      isCorporate,
    } = body ?? {};

    // Явное приведение типов после safeJsonBody — все поля unknown.
    const deliveryDateStr = typeof deliveryDate === "string" ? deliveryDate : undefined;

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: "Корзина пуста" },
        { status: 400 }
      );
    }

    // 1. Идемпотентность (G6-a): повторный POST с тем же ключом (клиентским
    //    или авто-ключом отпечатка корзины) возвращает СУЩЕСТВУЮЩИЙ заказ
    //    вместо создания нового. До anti-fraud — повтор не расходует лимит.
    const clientKey = extractIdempotencyKey(request);
    const orderFingerprint = computeOrderFingerprint(
      items as OrderItemInput[],
      deliveryAddress,
      deliveryDate,
      deliveryTime
    );
    const activeKeyInitial = clientKey ?? deriveAutoIdempotencyKey(orderFingerprint);
    let activeKey = activeKeyInitial; // может быть перечекан на 23505 с «мёртвым» заказом
    let autoKeyRegenerated = false;

    const replayCandidate = await findReplayableOrder(
      user.userId as string,
      activeKey,
      clientKey != null
    );
    if (replayCandidate) {
      console.info("[orders] idempotency replay for key", clientKey ? "client" : "auto");
      return NextResponse.json(buildOrderReplay(replayCandidate), { status: 200 });
    }

    // 1a. Anti-fraud: не более 5 заказов в час с IP (после идемпотентности —
    //     повтор того же заказа не расходует лимит)
    const { checkFraudLimit } = await import("@/lib/anti-fraud");
    const fraudCheck = await checkFraudLimit(request, "order_create", user.userId as string);
    if (!fraudCheck.allowed) {
      const retryAfter = Math.ceil((fraudCheck.resetAt - Date.now()) / 1000);
      return NextResponse.json(
        {
          error: fraudCheck.reason,
          retryAfter,
        },
        {
          status: 429,
          headers: { "Retry-After": String(retryAfter) },
        }
      );
    }

    // 2. Корпоративный заказ — проверка организации
    if (isCorporate) {
      try {
        const { verifyForCorporateOrder } = await import("@/lib/organization-gate");
        const corpCheck = await verifyForCorporateOrder(user.userId as string);
        if (!corpCheck.allowed) {
          return NextResponse.json(
            { error: `Корпоративный заказ невозможен: ${corpCheck.reason}` },
            { status: 403 }
          );
        }
      } catch (e: any) {
        console.warn("[orders] Corporate verification failed:", e?.message);
      }
    }

    // 3. Товары — ОДИН batch-запрос + published-check (Gate 20 G6-b).
    //    Раньше: по одному .eq("id") на позицию, а промахи молча пропускались
    //    (continue) → заказ выходил меньше ожидаемого без объяснения, и
    //    draft/unpublished товар спокойно попадал в заказ. Паттерн — checkout:
    //    серверная истина из products + отказ с понятным списком проблемных
    //    позиций (422 Unprocessable Content).
    const productIds = [
      ...new Set(
        (items as OrderItemInput[])
          .map((item) => (typeof item?.productId === "string" ? item.productId : ""))
          .filter((id) => id.length > 0)
      ),
    ];

    interface ProductRow {
      id: string;
      title: string;
      price: number;
      images: string[] | null;
      confectioner_id: string | null;
      status: string;
    }
    const productsMap = new Map<string, ProductRow>();
    if (productIds.length > 0) {
      const { data: products, error: productsErr } = await supabaseAdmin
        .from("products")
        .select("id, title, price, images, confectioner_id, status")
        .in("id", productIds);

      if (productsErr) {
        console.error("[orders] products load error:", productsErr.message);
        return NextResponse.json(
          { error: "Ошибка загрузки товаров" },
          { status: 500 }
        );
      }
      for (const p of (products || []) as ProductRow[]) productsMap.set(p.id, p);
    }

    // 3a. Проблемные позиции: товар не найден / не опубликован → 422 со
    //     списком (не молчаливый skip). Ср. checkout: «Товары недоступны: …».
    interface ItemProblem {
      productId: string;
      reason: string;
    }
    const problems: ItemProblem[] = [];
    for (const item of items as OrderItemInput[]) {
      const pid = typeof item?.productId === "string" ? item.productId : "";
      const product = pid.length > 0 ? productsMap.get(pid) : undefined;
      if (pid.length === 0) {
        problems.push({ productId: "(без productId)", reason: "не указан productId" });
      } else if (!product) {
        problems.push({ productId: pid, reason: "товар не найден" });
      } else if (product.status !== "published") {
        problems.push({
          productId: pid,
          reason: `товар не опубликован (status=${product.status})`,
        });
      }
    }
    if (problems.length > 0) {
      return NextResponse.json(
        {
          error: `Некоторые позиции заказа недоступны: ${problems
            .map((p) => `${p.productId} (${p.reason})`)
            .join(", ")}`,
          invalidItems: problems,
        },
        { status: 422 }
      );
    }

    // 3-4. Расчёт суммы заказа + подготовка orderItems
    //     (цена — ТОЛЬКО из БД, клиентская цена не принимается)
    const orderItems: OrderItemRecord[] = [];
    let itemsTotal = 0;

    for (const item of items as OrderItemInput[]) {
      // Валидация quantity
      if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 999) {
        return NextResponse.json(
          { error: `Некорректное количество товара: ${item.quantity}` },
          { status: 400 }
        );
      }

      const product = productsMap.get(item.productId);
      if (!product) {
        // Недостижимо после problems-гейта выше — защита для TS.
        return NextResponse.json(
          { error: `Товар не найден: ${item.productId}` },
          { status: 422 }
        );
      }

      const itemTotal = Number(product.price) * item.quantity;
      itemsTotal += itemTotal;

      orderItems.push({
        product_id: product.id,
        title: product.title,
        image: ((product.images as string[]) || [])[0] || "",
        price: Number(product.price),
        quantity: item.quantity,
        customization: item.customization ?? null,
      });
    }

    // 6. ConfectionerId из первого товара + снапшот тарифа
    //    (кондитер первого товара — прежняя семантика, лишний select убран)
    let confectionerId: string | null =
      productsMap.get((items as OrderItemInput[])[0]?.productId ?? "")?.confectioner_id ?? null;
    let tariffSnapshot: string | null = null;
    let commissionRateSnapshot: number | null = null;
    let legalStatusSnapshot: string | null = null;

    // G3 (Gate 20): снапшот тарифа/комиссии через единый helper — профиль
    // кондитера ищется ТОЛЬКО по confectioners.userId (канон 0034). Прежде
    // здесь был .eq("id", confectionerId), где confectionerId — auth-UUID,
    // а confectioners.id — 'conf_*'-PK → запрос всегда промахивался,
    // снапшоты писались null и эскроу/payout считали по дефолтным 15%.
    const snap = await resolveConfectionerTariff(confectionerId);
    tariffSnapshot = snap.tariff;
    commissionRateSnapshot = snap.commissionRate;
    legalStatusSnapshot = snap.legalStatus;

    // 5. Валидация deliveryCost (Gate 20 G6-c): серверная истина — константа
    //    MAX_DELIVERY_COST_RUB (выведена из DELIVERY-конфига в finance.ts;
    //    табличные зоны delivery_zones — спящая зона без читателей/сидов).
    //    Раньше: безмолвный clamp Math.max(0, Math.min(x, 5000)) — клиент мог
    //    подсунуть ЛЮБУЮ стоимость (0₽ или 4999₽) и она молча попадала в заказ.
    //    Теперь: значение вне 0..MAX → 422; отсутствие поля → 0 (как раньше).
    const rawDeliveryCost =
      deliveryCost === undefined || deliveryCost === null ? 0 : Number(deliveryCost);
    if (!Number.isFinite(rawDeliveryCost) || rawDeliveryCost < 0 || rawDeliveryCost > MAX_DELIVERY_COST_RUB) {
      return NextResponse.json(
        {
          error: `Некорректная стоимость доставки: допустимо 0–${MAX_DELIVERY_COST_RUB}₽`,
        },
        { status: 422 }
      );
    }
    const safeDeliveryCost = Math.round(rawDeliveryCost);

    // 7. Серверная валидация промокода
    let promoCodeId: string | null = null;
    let promoCodeApplied: string | null = null;
    let promoDiscount = 0;
    if (promoCodeInput) {
      try {
        const { validatePromoCode } = await import("@/lib/promo-codes");
        const promoResult = await validatePromoCode({
          code: String(promoCodeInput).trim(),
          userId: user.userId as string,
          userRoles: (user.roles as string[]) || ["CUSTOMER"],
          orderAmount: itemsTotal,
          confectionerId: confectionerId || undefined,
        });
        if (!promoResult.valid) {
          return NextResponse.json(
            { error: promoResult.reason || "Промокод недействителен" },
            { status: 400 }
          );
        }
        promoCodeId = promoResult.promoCodeId || null;
        promoCodeApplied = String(promoCodeInput).trim().toUpperCase();
        promoDiscount = promoResult.discountRub || 0;
      } catch (e: any) {
        console.error("[orders] Promo validation error:", e?.message);
        return NextResponse.json(
          { error: "Ошибка валидации промокода" },
          { status: 500 }
        );
      }
    }

    // 8. Бонусы (Gate 20 C3): предрасчёт фактического списания ДО создания заказа.
    // Раньше total фиксировался по ЗАПРОШЕННЫМ баллам, а redeemPoints (после insert)
    // валидировал запрос по балансу/лимиту — заказ создавался с завышенной скидкой
    // и отменялся постфактум. Теперь до insert вычисляем, сколько баллов реально
    // спишется (тот же calculateMaxRedeemable, что внутри redeemPoints), и считаем
    // total от фактического списания.
    let bonusPointsRedeemed = 0;
    let bonusDiscountRub = 0;
    const bonusPointsRequested =
      bonusPointsToRedeem && Number(bonusPointsToRedeem) > 0
        ? Number(bonusPointsToRedeem)
        : 0;

    let bonusPointsToApply = 0;
    if (bonusPointsRequested > 0) {
      const { resolveRedeemablePoints, MIN_REDEMPTION_POINTS: MIN_REDEEM, MAX_REDEMPTION_PERCENT: MAX_REDEEM_PCT } =
        await import("@/lib/loyalty-config");
      const { data: bonusProfile } = await supabaseAdmin
        .from("profiles")
        .select("bonus_balance")
        .eq("id", user.userId as string)
        .maybeSingle();
      const bonusBalance =
        (bonusProfile as { bonus_balance?: number | null } | null)?.bonus_balance || 0;
      const amountAfterPromo = Math.max(0, itemsTotal + safeDeliveryCost - promoDiscount);
      const resolved = resolveRedeemablePoints({
        requestedPoints: bonusPointsRequested,
        orderAmount: amountAfterPromo,
        balance: bonusBalance,
      });
      if (resolved.points < MIN_REDEEM) {
        // Честный отказ ДО insert — никаких CANCELLED-заготовок, откатов промокода
        // и фантомных событий order.created.
        return NextResponse.json(
          {
            error: `Недостаточно бонусов: запрошено ${bonusPointsRequested}, доступно к списанию ${resolved.points} (минимум ${MIN_REDEEM} баллов, не более ${MAX_REDEEM_PCT}% суммы заказа)`,
          },
          { status: 400 }
        );
      }
      bonusPointsToApply = resolved.points;
    }

    // 1 балл = 1 рубль — скидка закладывается в заказ по ФАКТИЧЕСКОМУ списанию
    bonusDiscountRub = bonusPointsToApply;

    // Итоговая сумма: товары + доставка − промо-скидка − бонусная скидка
    const totalDiscount = promoDiscount + bonusDiscountRub;
    let finalTotal = Math.max(1, itemsTotal + safeDeliveryCost - totalDiscount);

    // 9. Создание заказа в БД (G6-f: коллизия номера → до 3 retry, ниже)
    const buildInsertPayload = (orderNumber: string) => ({
      number: orderNumber,
      user_id: user.userId as string,
      confectioner_id: confectionerId,
      status: "PENDING",
      total: finalTotal,
      delivery_address: typeof deliveryAddress === "string" ? deliveryAddress : null,
      delivery_date: deliveryDateStr ? new Date(deliveryDateStr).toISOString() : null,
      delivery_time: typeof deliveryTime === "string" ? deliveryTime : null,
      delivery_cost: safeDeliveryCost,
      payment_method: typeof paymentMethod === "string" ? paymentMethod : "card",
      payment_status: "pending",
      comment: typeof comment === "string" ? comment : null,
      tariff_snapshot: tariffSnapshot,
      commission_rate_snapshot: commissionRateSnapshot,
      legal_status_snapshot: legalStatusSnapshot,
      bonus_points_redeemed: bonusPointsToApply,
      bonus_discount_rub: bonusDiscountRub,
      promo_code_applied: promoCodeApplied,
      promo_code_id: promoCodeId,
      promo_discount: promoDiscount,
      // G6-a: ключ идемпотентности в metadata — уникальный индекс 0060
      // (user_id, metadata->>'idempotency_key') закрывает гонку параллельных POST
      metadata: {
        items_count: orderItems.length,
        idempotency_key: activeKey,
        order_fingerprint: orderFingerprint,
      },
    });

    const insertOrderOnce = async (orderNumber: string) =>
      (await supabaseAdmin
        .from("orders")
        .insert(buildInsertPayload(orderNumber))
        .select("id, number")
        .single()) as { data: { id: string; number: string } | null; error: { code?: string; message: string } | null };

    // G6-f: чеканка номера — детерминированно РАЗЛИЧНАЯ в пределах запроса
    // (Date.now() в одной миллисекунде даёт тот же хвост: перечекан авто-ключа
    // мог невольно повторить коллизию; seed инкрементируется при каждой чеканке).
    let numberSeed = Number(String(Date.now()).slice(-6));
    const mintOrderNumber = (): string => {
      numberSeed = (numberSeed + 1) % 1_000_000;
      return `UK-${new Date().getFullYear()}-${String(numberSeed).padStart(6, "0")}`;
    };
    const firstOrderNumber = mintOrderNumber();
    let { data: order, error: orderErr } = await insertOrderOnce(firstOrderNumber);

    // Класс 23505 различаем по имени констрейнта в сообщении:
    //   uq_orders_idempotency (0060) — гонка идемпотентности → replay/перечекан ключа;
    //   иначе (orders_number_key, prisma 0001) — коллизия номера → G6-f retry.
    const pgCode = (orderErr as { code?: string } | null)?.code;
    const pgMessage = (orderErr as { message?: string } | null)?.message ?? "";
    const isIdemCollision = pgCode === "23505" && pgMessage.includes("uq_orders_idempotency");

    if ((orderErr || !order) && pgCode === "23505") {
      // Гонка двух параллельных POST с одним ключом: уникальный индекс 0060
      // отдал 23505 проигравшему — возвращаем СУЩЕСТВУЮЩИЙ заказ (replay),
      // не два (паттерн checkout P1.1 §8). Поиск по ключу для коллизии номера
      // безопасно промахивается (у победителя другой ключ).
      const winner = await findReplayableOrder(
        user.userId as string,
        activeKey,
        clientKey != null
      );
      if (winner) {
        console.info("[orders] idempotency race resolved via unique index (0060)");
        return NextResponse.json(buildOrderReplay(winner), { status: 200 });
      }
      // Победитель не нашёлся И collided именно индекс идемпотентности:
      // авто-ключ указывает на «мёртвый» заказ (напр. CANCELLED после бонус-
      // сбоя в ту же минуту) — перечеканиваем авто-ключ И номер («мёртвый»
      // заказ держит прежний номер → в реальной БД тот же номер снова упал
      // бы по orders_number_key) и пробуем ещё раз. Для клиентского ключа
      // перечекан запрещён (replay-семантика), для коллизии номера бессмыслен.
      if (isIdemCollision && !clientKey && !autoKeyRegenerated) {
        autoKeyRegenerated = true;
        activeKey = `${activeKeyInitial}-x${randomBytes(6).toString("hex")}`;
        ({ data: order, error: orderErr } = await insertOrderOnce(mintOrderNumber()));
      }
    }

    // G6-f: коллизия номера заказа (orders_number_key) — номер из Date.now()
    // при нагрузке может совпасть у двух разных заказов (другой пользователь/
    // ключ — идемпотентный race-resolution выше не срабатывает). Прежде —
    // безусловный 500, покупатель терял корзину. Теперь: до 3 повторов с
    // новым номером (монотонная чеканка — повтор безопасно отличается даже
    // в одной миллисекунде).
    if ((orderErr || !order) && pgCode === "23505" && !isIdemCollision) {
      for (let attempt = 1; attempt <= 3 && (orderErr || !order); attempt++) {
        const retryNumber = mintOrderNumber();
        console.warn(
          `[orders] order number collision, retry ${attempt}/3: ${retryNumber}`
        );
        ({ data: order, error: orderErr } = await insertOrderOnce(retryNumber));
      }
    }

    if (orderErr || !order) {
      console.error("[orders] POST create error:", orderErr?.message);
      return NextResponse.json(
        { error: "Ошибка при создании заказа" },
        { status: 500 }
      );
    }

    // Создать order_items
    const orderItemsInsert = orderItems.map((item) => ({
      order_id: order.id,
      product_id: item.product_id,
      title: item.title,
      image: item.image,
      price: item.price,
      quantity: item.quantity,
      customization: item.customization,
    }));

    const { error: itemsErr } = await supabaseAdmin
      .from("order_items")
      .insert(orderItemsInsert);

    if (itemsErr) {
      // G6-d: компенсация как в checkout — заказ-сирота без позиций недопустим.
      // Удаляем заказ (позже бонус-логика ещё не выполнялась, промокод не
      // применён — откатывать больше нечего); клиент получает 500 без сироты.
      // События order.created (n8n + ops) перенесены НИЖЕ — после успешной
      // вставки позиций: фантомных событий для удалённого заказа нет.
      console.error("[orders] items insert error:", itemsErr.message);
      const { error: orphanDelErr } = await supabaseAdmin
        .from("orders")
        .delete()
        .eq("id", order.id);
      if (orphanDelErr) {
        console.error(
          "[orders] orphan order compensation failed:",
          orphanDelErr.message,
          order.id
        );
      } else {
        console.warn("[orders] orphan order compensated (deleted):", order.id);
      }
      return NextResponse.json(
        { error: "Ошибка создания позиций заказа" },
        { status: 500 }
      );
    }

    // n8n: order.created (fail-safe) — ТОЛЬКО после успешной вставки позиций
    void emitEvent("order.created", {
      orderId: order.id,
      orderNumber: order.number,
      total: finalTotal,
      userId: user.userId as string,
    }).catch(() => {});

    // ops: event log (append-only, fail-safe)
    void recordEvent("order.created", {
      entityType: "order",
      entityId: order.id,
      actorId: user.userId as string,
      payload: { number: order.number, total: finalTotal },
    });

    // 8.5. Реальное списание бонусов через redeemPoints (с реальным orderId).
    // Размер списания предрасчитан на шаге 8 и заложен в total — расхождение
    // возможно только в гонке (баланс изменился между шагами 8 и RPC); в этом
    // случае redeemPoints бросает ошибку и заказ отменяется ниже.
    if (bonusPointsToApply > 0) {
      try {
        const { redeemPoints } = await import("@/lib/loyalty");
        const result = await redeemPoints(
          user.userId as string,
          order.id,
          finalTotal,
          bonusPointsToApply
        );
        bonusPointsRedeemed = result.redeemedPoints;
        // Защита от дрейфа: если фактически списано не то, что заложено в total,
        // пересчитываем заказ по факту — инвариант «скидка == списание».
        if (result.redeemedPoints !== bonusPointsToApply) {
          bonusDiscountRub = result.discountRub;
          finalTotal = Math.max(1, itemsTotal + safeDeliveryCost - promoDiscount - bonusDiscountRub);
          await supabaseAdmin
            .from("orders")
            .update({
              total: finalTotal,
              bonus_points_redeemed: result.redeemedPoints,
              bonus_discount_rub: bonusDiscountRub,
            })
            .eq("id", order.id);
        }
        console.info(
          `[orders] Redeemed ${bonusPointsRedeemed} bonus points for order ${order.number}`
        );
      } catch (e: any) {
        // Недостаточно бонусов — отменить заказ.
        // G6-e: промокод к этому моменту ЕЩЁ НЕ применён (applyPromoCodeToOrder
        // вызывается ниже, после успешного списания бонусов) — прежний наивный
        // декремент used_count здесь ВЫЧИТАЛ ЧУЖИЕ использования (инкремент
        // этого запроса ещё не был сделан) — удалён.
        console.error("[orders] redeemPoints failed:", e?.message);
        await supabaseAdmin
          .from("orders")
          .update({
            status: "CANCELLED",
            payment_status: "failed",
            comment: `Отмена: недостаточно бонусов (${e?.message || "unknown"})`,
          })
          .eq("id", order.id);

        return NextResponse.json(
          { error: e?.message || "Недостаточно бонусов", orderId: order.id },
          { status: 400 }
        );
      }
    }

    // 10. Промокод: применяем через ЕДИНЫЙ механизм checkout (G6-e).
    //     Раньше здесь был read-modify-write used_count (select → +1 → update):
    //     две параллельные POST с одним кодом давали used_count +1 вместо +2,
    //     лимит max_uses протекал, а журнал promo_code_usages не писался вовсе
    //     (per-user защита validatePromoCode не работала для этого пути).
    //     applyPromoCodeToOrder: атомарный RPC increment_promo_used_count +
    //     запись в promo_code_usages (идемпотентна по 23505) + каноническая
    //     связка orders.promo_code/promo_discount. Fail-safe (как в checkout):
    //     сбой применения не откатывает заказ — счётчик корректируется ревизией.
    if (promoCodeId && promoCodeApplied) {
      try {
        const { applyPromoCodeToOrder } = await import("@/lib/promo-codes");
        await applyPromoCodeToOrder({
          code: promoCodeApplied,
          promoCodeId,
          orderId: order.id,
          discountRub: promoDiscount,
          userId: user.userId as string, // Этап 10 §C1: журнал promo_code_usages
        });
      } catch (promoApplyErr: any) {
        console.warn(
          "[orders] promo apply failed (non-blocking):",
          promoApplyErr?.message
        );
      }
    }

    // 11. Уведомления: покупателю + кондитеру (non-blocking)
    try {
      const { sendNotification } = await import("@/lib/notifications");
      await sendNotification({
        userId: user.userId as string,
        template: "ORDER_CREATED",
        vars: {
          orderNumber: order.number,
          total: finalTotal,
        },
        data: { orderId: order.id, type: "order_created" },
        // P1.1: дедуп события — повторная эмиссия не задвоит уведомление
        dedupKey: `order-created:${order.id}`,
      });

      if (confectionerId) {
        // G7 (Gate 20): confectionerId — auth-UUID (products.confectioner_id),
        // профиль ищем по «userId» (прежде .eq("id", …) промахивался и
        // уведомление кондитеру о новом заказе не отправлялось никогда).
        const { data: confUser } = await supabaseAdmin
          .from("confectioners")
          .select("userId")
          .eq("userId", confectionerId)
          .maybeSingle();
        if (confUser) {
          await sendNotification({
            userId: confUser.userId,
            template: "NEW_MESSAGE",
            vars: {
              senderName: "Новый заказ",
              text: `Заказ #${order.number} на сумму ${finalTotal} ₽`,
            },
            data: { orderId: order.id, type: "new_order" },
            dedupKey: `order-created-cf:${order.id}`,
          });
        }
      }
    } catch (notifErr: any) {
      console.warn("[orders] Notification failed (non-blocking):", notifErr?.message);
    }

    // 12. Создание chat-комнаты для заказа (non-blocking)
    try {
      const { ensureOrderChatRoom } = await import("@/lib/chat-automation");
      const chatRoomId = await ensureOrderChatRoom(order.id);
      console.info(`[orders] Auto-chat room created: ${chatRoomId} for order ${order.number}`);
    } catch (chatErr: any) {
      console.warn("[orders] Auto-chat creation failed (non-blocking):", chatErr?.message);
    }

    // 13. Telegram уведомление о новом заказе (non-blocking)
    try {
      const { notifyNewOrder } = await import("@/lib/telegram-bot");
      await notifyNewOrder({
        orderNumber: order.number,
        customerName: user.name || "Клиент",
        total: finalTotal,
        items: orderItems.map((item) => ({
          title: item.title,
          quantity: item.quantity,
          price: item.price,
        })),
        confectionerName: undefined, // можно загрузить через отдельный запрос
        paymentMethod: typeof paymentMethod === "string" ? paymentMethod : "card",
        deliveryDate:
          deliveryDateStr
            ? new Date(deliveryDateStr).toLocaleDateString("ru-RU")
            : undefined,
      });
    } catch (tgErr: any) {
      console.warn("[orders] Telegram notification failed (non-blocking):", tgErr?.message);
    }

    // 14. Яндекс Метрика: server-side трекинг заказа (non-blocking)
    try {
      const { trackEventServer } = await import("@/lib/yandex-metrika");
      await trackEventServer("order_created", {
        order_id: order.id,
        order_number: order.number,
        revenue: finalTotal,
        items_count: orderItems.length,
      });
    } catch (ymErr: any) {
      console.warn("[orders] Yandex Metrika tracking failed (non-blocking):", ymErr?.message);
    }

    // 15. Email: уведомление клиенту о новом заказе (non-blocking)
    try {
      const { sendTemplateEmail } = await import("@/lib/email");
      const { data: customer } = await supabaseAdmin
        .from("profiles")
        .select("email, name")
        .eq("id", user.userId as string)
        .maybeSingle();
      if (customer?.email) {
        await sendTemplateEmail("order_created", {
          to: customer.email,
          toName: customer.name,
          userId: user.userId as string,
          orderId: order.id,
          params: {
            orderNumber: order.number,
            customerName: customer.name,
            total: finalTotal,
            items: orderItems.map((item) => ({
              title: item.title,
              quantity: item.quantity,
              price: item.price,
            })),
            deliveryDate:
              deliveryDateStr
                ? new Date(deliveryDateStr).toLocaleDateString("ru-RU")
                : "не указана",
            paymentMethod: typeof paymentMethod === "string" ? paymentMethod : "card",
          },
        });
      }
    } catch (emailErr: any) {
      console.warn("[orders] Email notification failed (non-blocking):", emailErr?.message);
    }

    return NextResponse.json(
      {
        order: {
          id: order.id,
          number: order.number,
          status: "PENDING",
          total: finalTotal,
          items_count: orderItems.length,
          bonus_points_redeemed: bonusPointsRedeemed,
          promo_code_applied: promoCodeApplied,
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("POST /api/orders error:", error?.message);
    return NextResponse.json(
      { error: "Внутренняя ошибка сервера" },
      { status: 500 }
    );
  }
}
