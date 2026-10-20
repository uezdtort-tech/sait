/**
 * POST /api/quotes/create — покупатель отправляет запрос цен кондитерам
 * GET  /api/quotes/my — покупатель видит свои запросы
 * GET  /api/quotes/confectioner — кондитер видит запросы к нему
 *
 * Логика:
 *   1. Покупатель собирает торт в конструкторе
 *   2. Выбирает до 5 кондитеров в локации
 *   3. Отправляет запрос (quote_request) — все кондитеры получают уведомление
 *   4. Каждый кондитер отвечает ценовым предложением (confectioner_quote)
 *   5. Покупатель сравнивает предложения и выбирает лучшее
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/auth";
import { safeJsonBody, HttpError, handleRouteError } from "@/lib/http-helpers";

export const runtime = "nodejs";

// =====================================================================
// POST /api/quotes/create — создать запрос цен
// =====================================================================

interface QuoteRequestBody {
  product_type?: string;
  product_type_label?: string;
  event_type?: string;
  base?: string;
  filling?: string;
  filling_id?: string;
  coating?: string;
  decorations?: string[];
  dietary?: string[];
  servings?: number;
  quantity?: number;
  tiers?: number;
  shape?: string;
  inscription?: string;
  comment?: string;
  city: string;
  delivery_date?: string;
  delivery_type?: string;
  address?: string;
  discount_requested?: boolean;
  discount_percent?: number;
  discount_comment?: string;
  estimated_price?: number;
  estimated_delivery_cost?: number;
  confectioner_ids: string[];
}

// =====================================================================
// Валидация тела POST (Gate 20 B4): estimated_price — целые неотрицательные
// копейки (0023), текстовые поля ограничены, числа — целые. 422 на невалидных.
// =====================================================================

const TEXT_LIMITS: Array<[keyof QuoteRequestBody, number]> = [
  ["product_type", 100],
  ["product_type_label", 100],
  ["event_type", 100],
  ["base", 100],
  ["filling", 100],
  ["filling_id", 100],
  ["coating", 100],
  ["shape", 100],
  ["inscription", 100],
  ["delivery_date", 32],
  ["delivery_type", 32],
  ["address", 500],
  ["discount_comment", 500],
  ["city", 200],
  ["comment", 2000],
];

const INTEGER_LIMITS: Array<[keyof QuoteRequestBody, number]> = [
  ["estimated_price", Number.MAX_SAFE_INTEGER],
  ["estimated_delivery_cost", Number.MAX_SAFE_INTEGER],
  ["servings", 1000],
  ["quantity", 1000],
  ["tiers", 20],
];

export function validateQuoteBody(body: QuoteRequestBody): void {
  for (const [field, max] of TEXT_LIMITS) {
    const value = body[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== "string") {
      throw new HttpError(422, `Поле "${field}" должно быть строкой`);
    }
    if (value.length > max) {
      throw new HttpError(422, `Поле "${field}" слишком длинное (макс ${max} символов)`);
    }
  }

  for (const field of ["decorations", "dietary"] as const) {
    const value = body[field];
    if (value === undefined || value === null) continue;
    if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) {
      throw new HttpError(422, `Поле "${field}" должно быть массивом строк`);
    }
    if (value.length > 30 || value.some((v) => (v as string).length > 100)) {
      throw new HttpError(422, `Поле "${field}": не более 30 значений по 100 символов`);
    }
  }

  for (const [field, max] of INTEGER_LIMITS) {
    const value = body[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > max) {
      throw new HttpError(
        422,
        `Поле "${field}" должно быть целым неотрицательным числом (макс ${max})`
      );
    }
  }

  if (
    body.discount_percent !== undefined &&
    body.discount_percent !== null &&
    (typeof body.discount_percent !== "number" ||
      !Number.isInteger(body.discount_percent) ||
      body.discount_percent < 0 ||
      body.discount_percent > 100)
  ) {
    throw new HttpError(422, "Поле \"discount_percent\" должно быть целым числом 0..100");
  }

  if (body.confectioner_ids.some((id) => typeof id !== "string" || id.length === 0 || id.length > 100)) {
    throw new HttpError(422, "Поле \"confectioner_ids\" должно быть массивом непустых id (≤100 символов)");
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(req);
    if (!user) throw new HttpError(401, "Не авторизован");

    const { data: body, error: parseError } = await safeJsonBody<QuoteRequestBody>(req);
    if (parseError || !body) {
      throw new HttpError(400, parseError || "Невалидный JSON");
    }

    // Валидация: до 5 кондитеров
    if (!body.confectioner_ids || body.confectioner_ids.length === 0) {
      throw new HttpError(400, "Выберите хотя бы одного кондитера");
    }
    if (body.confectioner_ids.length > 5) {
      throw new HttpError(400, "Максимум 5 кондитеров на один запрос");
    }
    if (!body.city) {
      throw new HttpError(400, "Укажите город");
    }

    // Валидация тела (Gate 20 B4): 422 на невалидных данных.
    validateQuoteBody(body);

    // Проверка существования кондитеров (Gate 20 B4): прежде любые строки
    // принимались как confectioner_ids — запрос уходил в пустоту. Профиль
    // кондитера = evidence роли (confectioners.id, канон 0034).
    // Одновременно резолвим получателей уведомлений для B1 (одна выборка).
    const { data: recipientRows, error: recipientsError } = await supabaseAdmin
      .from("confectioners")
      .select("id, userId")
      .in("id", body.confectioner_ids);

    if (recipientsError) {
      throw new HttpError(500, "DB error", recipientsError.message);
    }

    const knownIds = new Set((recipientRows || []).map((r) => r.id));
    const unknownIds = body.confectioner_ids.filter((id) => !knownIds.has(id));
    if (unknownIds.length > 0) {
      throw new HttpError(
        422,
        `Некоторые кондитеры не найдены или более недоступны: ${unknownIds.join(", ")}`
      );
    }

    // Создать запрос
    const { data: quoteRequest, error: insertError } = await supabaseAdmin
      .from("quote_requests")
      .insert({
        customer_id: user.userId,
        customer_name: user.name || "Покупатель",
        product_type: body.product_type,
        product_type_label: body.product_type_label,
        event_type: body.event_type,
        base: body.base,
        filling: body.filling,
        filling_id: body.filling_id,
        coating: body.coating,
        decorations: body.decorations || [],
        dietary: body.dietary || [],
        servings: body.servings,
        quantity: body.quantity,
        tiers: body.tiers || 1,
        shape: body.shape,
        inscription: body.inscription,
        comment: body.comment,
        city: body.city,
        delivery_date: body.delivery_date,
        delivery_type: body.delivery_type || "delivery",
        address: body.address,
        discount_requested: body.discount_requested || false,
        discount_percent: body.discount_percent || 0,
        discount_comment: body.discount_comment,
        estimated_price: body.estimated_price || 0,
        estimated_delivery_cost: body.estimated_delivery_cost || 0,
        confectioner_ids: body.confectioner_ids,
        status: "sent",
      })
      .select()
      .single();

    if (insertError) {
      throw new HttpError(500, "DB error", insertError.message);
    }

    // Уведомить кондитеров. Gate 20 B1: прежде insert шёл с user_id: null
    // (NOT NULL по 0010) и колонкой `data` (в схеме `metadata`) внутри
    // forEach без await — все уведомления молча падали. Теперь получатели
    // резолвятся через confectioners (confectioner_ids → userId, выборка
    // выше — там же валидация B4), ошибки фиксируются в server-side логе,
    // но основной ответ не роняется.
    const recipients = (recipientRows || []).filter((r) => Boolean(r.userId));
    if (recipients.length < body.confectioner_ids.length) {
      console.warn(
        `[quotes] quote_request ${quoteRequest.id}: ${body.confectioner_ids.length - recipients.length} из ${body.confectioner_ids.length} кондитеров без профиля/userId — уведомление не отправлено`
      );
    }

    const notificationResults = await Promise.allSettled(
      recipients.map((recipient) =>
        supabaseAdmin.from("notifications").insert({
          user_id: recipient.userId,
          type: "new_quote_request",
          title: "Новый запрос на торт!",
          body: `Запрос от ${user.name || "покупателя"} в г. ${body.city}. Срок: ${body.delivery_date || "не указан"}`,
          metadata: { quote_request_id: quoteRequest.id, confectioner_id: recipient.id },
        })
      )
    );

    const failedNotifications = notificationResults.filter(
      (r) => r.status === "rejected" || (r.status === "fulfilled" && r.value.error)
    );
    if (failedNotifications.length > 0) {
      console.error(
        `[quotes] notifications failed for quote_request ${quoteRequest.id}: ${failedNotifications.length}/${recipients.length}`,
        JSON.stringify(
          failedNotifications.map((r) =>
            r.status === "rejected"
              ? (r.reason as Error)?.message
              : (r as PromiseFulfilledResult<{ error: { message: string } }>).value.error?.message
          )
        )
      );
    }

    return NextResponse.json(
      {
        quoteRequest,
        message: `Запрос отправлен ${body.confectioner_ids.length} кондитер(ам)! Ожидайте предложений в течение 48 часов.`,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleRouteError(error);
  }
}

// =====================================================================
// GET /api/quotes/my — мои запросы (для покупателя)
// GET /api/quotes/confectioner — запросы к кондитеру
// =====================================================================

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(req);
    if (!user) throw new HttpError(401, "Не авторизован");

    const { searchParams } = new URL(req.url);
    const mode = searchParams.get("mode") || "my";

    if (mode === "my") {
      // Запросы покупателя
      const { data: quotes, error } = await supabaseAdmin
        .from("quote_requests")
        .select(`
          *,
          confectioner_quotes:confectioner_quotes(*)
        `)
        .eq("customer_id", user.userId)
        .order("created_at", { ascending: false });

      if (error) {
        throw new HttpError(500, "DB error", error.message);
      }

      // Gate 20 B3: обогащаем ответы кондитеров бизнес-именем/аватаром —
      // покупатель должен видеть, КТО предложил цену (иначе UI упирается
      // в голый confectioner_id).
      const confIds = Array.from(
        new Set(
          (quotes || []).flatMap((q) => (q.confectioner_quotes || []).map((c: { confectioner_id: string }) => c.confectioner_id))
        )
      );
      const confById = new Map<string, { businessName: string; avatar: string | null }>();
      if (confIds.length > 0) {
        const { data: confRows } = await supabaseAdmin
          .from("confectioners")
          .select("id, businessName, avatar")
          .in("id", confIds);
        for (const row of confRows || []) {
          confById.set(row.id, { businessName: row.businessName, avatar: row.avatar ?? null });
        }
      }

      const enriched = (quotes || []).map((q) => ({
        ...q,
        confectioner_quotes: (q.confectioner_quotes || []).map((c: { confectioner_id: string }) => ({
          ...c,
          confectioner_name: confById.get(c.confectioner_id)?.businessName ?? null,
          confectioner_avatar: confById.get(c.confectioner_id)?.avatar ?? null,
        })),
      }));

      return NextResponse.json({ quotes: enriched });
    }

    if (mode === "confectioner") {
      // Найти confectioner_id для текущего пользователя
      const { data: confectioner } = await supabaseAdmin
        .from("confectioners")
        .select("id")
        .eq("userId", user.userId)
        .maybeSingle();

      if (!confectioner) {
        throw new HttpError(403, "Вы не кондитер");
      }

      // Gate 20 B2: прежде было confectioner_quotes!inner — запросы БЕЗ
      // ответов (новые) скрывались inner-join'ом, кондитер их не видел.
      // Теперь: листинг без inner (новые видны, сортировка новые сверху),
      // свои ответы — вторым запросом с фильтром по confectioner_id
      // (чужие предложения не утекают).
      const { data: quotes, error } = await supabaseAdmin
        .from("quote_requests")
        .select("*")
        .contains("confectioner_ids", [confectioner.id])
        .order("created_at", { ascending: false });

      if (error) {
        throw new HttpError(500, "DB error", error.message);
      }

      const requestIds = (quotes || []).map((q) => q.id);
      const ownQuotes: Array<Record<string, unknown>> = [];
      if (requestIds.length > 0) {
        const { data: ownRows, error: ownError } = await supabaseAdmin
          .from("confectioner_quotes")
          .select(
            "id, quote_request_id, confectioner_id, subtotal, discount_percent, total_price, prep_days, available_date, comment, offered_packaging, offered_delivery, status, created_at"
          )
          .in("quote_request_id", requestIds)
          .eq("confectioner_id", confectioner.id);
        if (ownError) {
          throw new HttpError(500, "DB error", ownError.message);
        }
        ownQuotes.push(...(ownRows || []));
      }

      const ownByRequest = new Map(ownQuotes.map((q) => [q.quote_request_id, q]));
      const enriched = (quotes || []).map((q) => ({
        ...q,
        my_quote: ownByRequest.get(q.id) ?? null,
      }));

      return NextResponse.json({ quotes: enriched, confectioner_id: confectioner.id });
    }

    throw new HttpError(400, "Неизвестный режим. Используйте ?mode=my или ?mode=confectioner");
  } catch (error) {
    return handleRouteError(error);
  }
}
