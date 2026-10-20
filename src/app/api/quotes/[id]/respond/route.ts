/**
 * POST /api/quotes/[id]/respond — кондитер отвечает на заявку (Gate 20 B3).
 *
 * Body:
 *   action: "quote" (default) | "decline"
 *   quote:   base_cost, filling_cost, coating_cost, decoration_cost,
 *            packaging_cost, printing_cost, storage_cost, delivery_cost,
 *            service_cost, custom_design_cost (копейки, целые ≥ 0),
 *            discount_percent (0..100), comment, prep_days, available_date,
 *            offered_packaging, offered_delivery
 *   decline: comment
 *
 * Эффект:
 *   quote   → upsert confectioner_quotes (status pending) +
 *             quote_requests.status = "quoted" (только из pending/sent) +
 *             уведомление покупателю;
 *   decline → upsert confectioner_quotes (status rejected, нулевые суммы,
 *             комментарий сохраняется) + уведомление покупателю
 *             (статус заявки не трогаем — остальные кондитеры ещё отвечают).
 *
 * Все суммы в копейках (миграция 0023). Уведомление fail-safe: ошибка —
 * server-side лог, основной ответ не роняется.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/auth";
import { safeJsonBody, HttpError, handleRouteError } from "@/lib/http-helpers";

export const runtime = "nodejs";

interface RespondBody {
  action?: "quote" | "decline";
  base_cost?: number;
  filling_cost?: number;
  coating_cost?: number;
  decoration_cost?: number;
  packaging_cost?: number;
  printing_cost?: number;
  storage_cost?: number;
  delivery_cost?: number;
  service_cost?: number;
  custom_design_cost?: number;
  discount_percent?: number;
  comment?: string;
  prep_days?: number;
  available_date?: string;
  offered_packaging?: string;
  offered_delivery?: string;
}

const COST_FIELDS = [
  "base_cost",
  "filling_cost",
  "coating_cost",
  "decoration_cost",
  "packaging_cost",
  "printing_cost",
  "storage_cost",
  "delivery_cost",
  "service_cost",
  "custom_design_cost",
] as const;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(req);
    if (!user) throw new HttpError(401, "Не авторизован");

    const { id: quoteRequestId } = await params;

    // Найти confectioner_id (канон 0034: профиль строго по userId)
    const { data: confectioner, error: confError } = await supabaseAdmin
      .from("confectioners")
      .select("id")
      .eq("userId", user.userId)
      .maybeSingle();

    if (confError || !confectioner) {
      throw new HttpError(403, "Вы не кондитер");
    }

    // Проверить, что запрос относится к этому кондитеру
    const { data: quoteRequest, error: qrError } = await supabaseAdmin
      .from("quote_requests")
      .select("id, confectioner_ids, city, customer_id")
      .eq("id", quoteRequestId)
      .maybeSingle();

    if (qrError || !quoteRequest) {
      throw new HttpError(404, "Запрос не найден");
    }

    if (!quoteRequest.confectioner_ids.includes(confectioner.id)) {
      throw new HttpError(403, "Этот запрос не направлен вам");
    }

    const { data: body, error: parseError } = await safeJsonBody<RespondBody>(req);
    if (parseError || !body) {
      throw new HttpError(400, parseError || "Невалидный JSON");
    }

    const action: "quote" | "decline" = body.action === "decline" ? "decline" : "quote";

    // --- Валидация (Gate 20 B3) ---
    if (body.comment !== undefined && body.comment !== null) {
      if (typeof body.comment !== "string" || body.comment.length > 1000) {
        throw new HttpError(422, "Поле \"comment\" должно быть строкой до 1000 символов");
      }
    }
    if (
      body.available_date !== undefined &&
      body.available_date !== null &&
      (typeof body.available_date !== "string" || body.available_date.length > 32)
    ) {
      throw new HttpError(422, "Поле \"available_date\" должно быть строкой до 32 символов");
    }

    // Все суммы — копейки
    const costs: Record<string, number> = {};
    if (action === "quote") {
      for (const field of COST_FIELDS) {
        const value = (body as Record<string, unknown>)[field];
        if (value === undefined || value === null) {
          costs[field] = 0;
          continue;
        }
        if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
          throw new HttpError(
            422,
            `Поле "${field}" должно быть целым неотрицательным числом копеек`
          );
        }
        costs[field] = value;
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

      if (
        body.prep_days !== undefined &&
        body.prep_days !== null &&
        (typeof body.prep_days !== "number" || !Number.isInteger(body.prep_days) || body.prep_days < 1 || body.prep_days > 60)
      ) {
        throw new HttpError(422, "Поле \"prep_days\" должно быть целым числом 1..60");
      }
    }

    // --- Расчёт суммы (только quote; decline — нулевые) ---
    let subtotal = 0;
    let discountPercent = 0;
    let discountAmount = 0;
    let totalPrice = 0;
    if (action === "quote") {
      subtotal = COST_FIELDS.reduce((sum, field) => sum + costs[field], 0);
      discountPercent = body.discount_percent || 0;
      discountAmount = Math.round((subtotal * discountPercent) / 100);
      totalPrice = subtotal - discountAmount;

      // Скидка в пределах лимита кондитера (confectioner_pricing по городу)
      const { data: pricing } = await supabaseAdmin
        .from("confectioner_pricing")
        .select("max_discount_percent, accepts_discount_requests")
        .eq("confectioner_id", confectioner.id)
        .eq("city", quoteRequest.city)
        .maybeSingle();

      if (pricing && discountPercent > pricing.max_discount_percent) {
        throw new HttpError(400, `Максимальная скидка: ${pricing.max_discount_percent}%`);
      }
    }

    // --- Upsert ценового предложения ---
    const quoteData = {
      quote_request_id: quoteRequestId,
      confectioner_id: confectioner.id,
      base_cost: action === "quote" ? costs.base_cost : 0,
      filling_cost: action === "quote" ? costs.filling_cost : 0,
      coating_cost: action === "quote" ? costs.coating_cost : 0,
      decoration_cost: action === "quote" ? costs.decoration_cost : 0,
      packaging_cost: action === "quote" ? costs.packaging_cost : 0,
      printing_cost: action === "quote" ? costs.printing_cost : 0,
      storage_cost: action === "quote" ? costs.storage_cost : 0,
      delivery_cost: action === "quote" ? costs.delivery_cost : 0,
      service_cost: action === "quote" ? costs.service_cost : 0,
      custom_design_cost: action === "quote" ? costs.custom_design_cost : 0,
      subtotal,
      discount_percent: discountPercent,
      discount_amount: discountAmount,
      total_price: totalPrice,
      prep_days: action === "quote" ? body.prep_days || 3 : 0,
      available_date: body.available_date,
      comment: body.comment ?? null,
      offered_packaging: action === "quote" ? body.offered_packaging : null,
      offered_delivery: action === "quote" ? body.offered_delivery : null,
      status: action === "quote" ? "pending" : "rejected",
    };

    const { data: existing } = await supabaseAdmin
      .from("confectioner_quotes")
      .select("id")
      .eq("quote_request_id", quoteRequestId)
      .eq("confectioner_id", confectioner.id)
      .maybeSingle();

    let quote;
    if (existing) {
      const { data: updated, error } = await supabaseAdmin
        .from("confectioner_quotes")
        .update(quoteData)
        .eq("id", existing.id)
        .select()
        .single();
      if (error) throw new HttpError(500, "DB error", error.message);
      quote = updated;
    } else {
      const { data: created, error } = await supabaseAdmin
        .from("confectioner_quotes")
        .insert(quoteData)
        .select()
        .single();
      if (error) throw new HttpError(500, "DB error", error.message);
      quote = created;
    }

    // quote: заявка переходит в "quoted" — только из живых статусов
    // (pending/sent): отменённая/просроченная заявка не реанимируется.
    if (action === "quote") {
      const { error: statusError } = await supabaseAdmin
        .from("quote_requests")
        .update({ status: "quoted", updated_at: new Date().toISOString() })
        .eq("id", quoteRequestId)
        .in("status", ["pending", "sent"]);
      if (statusError) {
        console.error(
          `[quotes/respond] failed to mark request ${quoteRequestId} quoted:`,
          statusError.message
        );
      }
    }

    // --- Уведомление покупателю (fail-safe: и {error}, и rejected-промис) ---
    const customerId = quoteRequest.customer_id;
    if (customerId) {
      const [notificationError] = await supabaseAdmin
        .from("notifications")
        .insert({
          user_id: customerId,
          type: "quote_response",
          title:
            action === "quote"
              ? "Новое ценовое предложение!"
              : "Кондитер отклонил заявку",
          body:
            action === "quote"
              ? `Предложение по вашему запросу (г. ${quoteRequest.city}). Цена: ${Math.round(totalPrice / 100)} ₽. Смотрите детали в кабинете.`
              : `Кондитер не сможет участвовать в вашем запросе (г. ${quoteRequest.city}).`,
          metadata: {
            quote_request_id: quoteRequestId,
            confectioner_id: confectioner.id,
            action,
            confectioner_quote_id: quote?.id ?? null,
          },
        })
        .then(
          (res: { error: { message: string } | null }) => [res.error] as const,
          (err: unknown) => [err] as const
        );
      if (notificationError) {
        console.error(
          `[quotes/respond] customer notification failed for ${quoteRequestId}:`,
          notificationError instanceof Error ? notificationError.message : notificationError
        );
      }
    }

    return NextResponse.json({
      quote,
      message:
        action === "quote"
          ? "Ваше ценовое предложение отправлено покупателю!"
          : "Заявка отклонена — покупатель уведомлён.",
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
