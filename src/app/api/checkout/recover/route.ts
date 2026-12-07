/**
 * POST /api/checkout/recover — восстановление потерянного ответа checkout.
 *
 * Исключительная ситуация: клиент отправил checkout, но ответ не дошёл
 * (сетевой сбой, закрытая вкладка, перезагрузка). Повторный POST /api/checkout
 * с тем же Idempotency-Key вернул бы replay, но только в окне 15 минут и
 * только если ключ пережил перезагрузку. Этот роут — серверная точка
 * восстановления, которая:
 *   1. находит СУЩЕСТВУЮЩИЙ заказ по ключу операции (metadata.idempotency_key,
 *      окно 30 дней — щедрее replay-окна) ЛИБО по активной позиции Personal
 *      Moments (negotiations.order_id или metadata.personal_moment);
 *   2. возвращает существующий заказ и АКТУАЛЬНУЮ ссылку на оплату;
 *   3. НИКОГДА не создаёт заказ и не запускает новую покупку (read-only).
 *
 * Auth: AUTHENTICATED (только свои заказы). Безопасность: владелец
 * проверяется на каждом шаге; чужая переговорка/заказ → found:false
 * (не раскрываем существование).
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/auth";
import { getPool } from "@/lib/postgrest/pool";
import { enforceRateLimit, getClientIP, RATE_LIMITS } from "@/lib/rate-limit";
import { handleRouteError } from "@/lib/http-helpers";

export const runtime = "nodejs";

/** Щедрое окно поиска по ключу: перезагрузка/возврат через дни (не 15 минут). */
const RECOVERY_WINDOW_DAYS = 30;

const RecoverSchema = z.object({
  idempotencyKey: z
    .string()
    .min(8)
    .max(100)
    .regex(/^[A-Za-z0-9._-]+$/)
    .optional(),
  negotiationId: z.string().uuid().optional(),
});

interface RecoveredOrderRow {
  id: string;
  number: string;
  total: number;
  subtotal: number | null;
  delivery_cost: number | null;
  discount: number | null;
  status: string;
  payment_status: string;
  created_at: string | null;
  [key: string]: unknown;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    // Rate limit — тот же пресет, что и payment/create (манипуляции с заказами)
    const blocked = await enforceRateLimit(
      request,
      `checkout-recover:${getClientIP(request)}`,
      RATE_LIMITS.payment.limit,
      RATE_LIMITS.payment.windowMs
    );
    if (blocked) return blocked as unknown as NextResponse;

    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: "Не авторизован" }, { status: 401 });
    }

    const parsed = RecoverSchema.safeParse(
      (await request.json().catch(() => null)) ?? {}
    );
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Некорректные данные: нужен idempotencyKey и/или negotiationId" },
        { status: 400 }
      );
    }
    const { idempotencyKey, negotiationId } = parsed.data;
    if (!idempotencyKey && !negotiationId) {
      return NextResponse.json({ found: false });
    }

    // === Путь 1: заказ по ключу операции ===
    if (idempotencyKey) {
      const since = new Date(
        Date.now() - RECOVERY_WINDOW_DAYS * 24 * 60 * 60 * 1000
      ).toISOString();
      const { data: order } = await supabaseAdmin
        .from("orders")
        .select(
          "id, number, total, subtotal, delivery_cost, discount, status, payment_status, created_at"
        )
        .eq("user_id", user.id)
        .eq("metadata->>idempotency_key", idempotencyKey)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (order) {
        return NextResponse.json(await buildRecoveredPayload(order as RecoveredOrderRow));
      }
    }

    // === Путь 2: заказ по активной позиции Personal Moments ===
    if (negotiationId) {
      const { data: neg } = await supabaseAdmin
        .from("negotiations")
        .select("order_id, user_id")
        .eq("id", negotiationId)
        .maybeSingle();
      // Чужая/несуществующая переговорка — found:false (без утечек)
      if (neg && neg.user_id === user.id && neg.order_id) {
        const { data: order } = await supabaseAdmin
          .from("orders")
          .select(
            "id, number, total, subtotal, delivery_cost, discount, status, payment_status, created_at"
          )
          .eq("id", neg.order_id)
          .eq("user_id", user.id)
          .maybeSingle();
        if (order) {
          return NextResponse.json(await buildRecoveredPayload(order as RecoveredOrderRow));
        }
      }

      // Связь могла не записаться (сбой между INSERT заказа и записью связи):
      // ищем заказ ПО СЕРВЕРНОМУ СНИМКУ metadata.personal_moment (0099).
      // JSON-arrow фильтры в локальном PostgREST-шиме не поддерживаются — pool.
      const pool = getPool();
      const res = await pool.query<RecoveredOrderRow>(
        `SELECT id::text, number, total, subtotal, delivery_cost, discount,
                status, payment_status, created_at
           FROM public.orders
          WHERE user_id = $1::uuid
            AND metadata->'personal_moment'->>'negotiationId' = $2
            AND status <> 'CANCELLED'
          ORDER BY created_at DESC
          LIMIT 1`,
        [user.id, negotiationId]
      );
      if (res.rows.length > 0) {
        return NextResponse.json(await buildRecoveredPayload(res.rows[0]));
      }
    }

    return NextResponse.json({ found: false });
  } catch (error) {
    return handleRouteError(error, {
      route: "/api/checkout/recover",
      component: "payments",
      requestId: request.headers.get("x-request-id") ?? undefined,
    });
  }
}

/** СУЩЕСТВУЮЩИЙ заказ + актуальная ссылка на оплату (без новых платежей). */
async function buildRecoveredPayload(order: RecoveredOrderRow) {
  const orderId = String(order.id);
  const [{ data: items }, { data: payments }] = await Promise.all([
    supabaseAdmin
      .from("order_items")
      .select("product_title, quantity, unit_price, total, selected_attributes")
      .eq("order_id", orderId),
    supabaseAdmin
      .from("payments")
      .select("yookassa_payment_id, status, method, metadata")
      .eq("order_id", orderId)
      .order("created_at", { ascending: false })
      .limit(1),
  ]);

  const pay = (payments?.[0] ?? null) as {
    yookassa_payment_id: string | null;
    status: string | null;
    method: string | null;
    metadata: Record<string, unknown> | null;
  } | null;

  // Актуальная ссылка на оплату: метод «direct» → страница успеха прямого
  // платежа; незавершённый платёж YooKassa → сохранённая confirmation_url;
  // завершённый платёж → страница успеха (статус заказа отрисует UI);
  // строка платежа отсутствует (stub/dev) → mock-confirm в dev, demo в prod.
  let paymentUrl: string;
  let paymentRoute: "platform" | "direct" = "platform";
  let isStub = false;
  if (!pay) {
    isStub = true;
    paymentUrl =
      process.env.NODE_ENV === "production"
        ? `/checkout/success?orderId=${orderId}&demo=true`
        : `/checkout/pay/${orderId}`;
  } else if (pay.method === "direct") {
    paymentRoute = "direct";
    paymentUrl = `/checkout/success?orderId=${orderId}&direct=1`;
  } else {
    const storedUrl = (pay.metadata as { confirmation_url?: string } | null)
      ?.confirmation_url;
    const payable = pay.status === "pending" || pay.status === "waiting_for_capture";
    isStub = !pay.yookassa_payment_id;
    paymentUrl =
      payable && storedUrl
        ? storedUrl
        : `/checkout/success?orderId=${orderId}${isStub ? "&demo=true" : ""}`;
  }

  return {
    found: true,
    recovered: true,
    idempotentReplay: true,
    orderId,
    orderNumber: order.number ?? "",
    total: Number(order.total ?? 0),
    subtotal: Number(order.subtotal ?? 0),
    deliveryCost: Number(order.delivery_cost ?? 0),
    discount: Number(order.discount ?? 0),
    orderStatus: String(order.status ?? ""),
    paymentStatus: String(order.payment_status ?? ""),
    paymentRoute,
    paymentUrl,
    isStub,
    createdAt: order.created_at ?? null,
    items: (items || []).map((i) => ({
      title: i.product_title,
      quantity: i.quantity,
      unitPrice: i.unit_price,
      total: i.total,
      selectedAttributes: i.selected_attributes,
    })),
  };
}
