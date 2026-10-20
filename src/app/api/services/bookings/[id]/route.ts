/**
 * PATCH /api/services/bookings/[id] — переходы статуса брони услуги
 * (Gate 20 B5: прежде существовали только GET/POST — брони навсегда
 * зависали в pending).
 *
 * Ownership: provider_id (владелец услуги) или user_id (клиент брони).
 * Статус-машина из миграции 0040:91 — CHECK (pending|confirmed|rejected|
 * cancelled|completed):
 *   provider: pending→confirmed|rejected, confirmed→completed|cancelled;
 *   customer: pending→cancelled, confirmed→cancelled.
 * CAS-лок по статусу (паритет с orders): 0 обновлённых строк → 409.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/auth";
import { emitEvent } from "@/lib/n8n";

export const runtime = "nodejs";

const ALLOWED_STATUSES = new Set(["pending", "confirmed", "rejected", "cancelled", "completed"]);

/** [role-флаг "provider"|"customer", from, to] */
const TRANSITIONS: Array<["provider" | "customer", string, string]> = [
  ["provider", "pending", "confirmed"],
  ["provider", "pending", "rejected"],
  ["provider", "confirmed", "completed"],
  ["provider", "confirmed", "cancelled"],
  ["customer", "pending", "cancelled"],
  ["customer", "confirmed", "cancelled"],
];

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: "Не авторизован" }, { status: 401 });
    }

    const { id: bookingId } = await params;

    const body = (await request.json().catch(() => null)) as
      | { status?: unknown; comment?: unknown }
      | null;
    const targetStatus = body?.status;
    if (typeof targetStatus !== "string" || !ALLOWED_STATUSES.has(targetStatus)) {
      return NextResponse.json(
        { error: "Поле status должно быть одним из: pending, confirmed, rejected, cancelled, completed" },
        { status: 400 }
      );
    }
    const comment =
      typeof body?.comment === "string" && body.comment.trim().length > 0
        ? body.comment.trim().slice(0, 500)
        : null;

    const { data: booking, error: bookingError } = await supabaseAdmin
      .from("service_bookings")
      .select("id, user_id, provider_id, status, service_product_id")
      .eq("id", bookingId)
      .maybeSingle();

    if (bookingError) {
      console.error("[services/bookings/:id] lookup error:", bookingError.message);
      return NextResponse.json({ error: "Ошибка чтения брони" }, { status: 500 });
    }
    if (!booking) {
      return NextResponse.json({ error: "Бронь не найдена" }, { status: 404 });
    }

    const isProvider = booking.provider_id === user.id;
    const isCustomer = booking.user_id === user.id;
    if (!isProvider && !isCustomer) {
      return NextResponse.json({ error: "Нет доступа к этой брони" }, { status: 403 });
    }

    const role: "provider" | "customer" = isProvider ? "provider" : "customer";
    const allowed = TRANSITIONS.some(
      ([r, from, to]) => r === role && from === booking.status && to === targetStatus
    );
    if (!allowed) {
      return NextResponse.json(
        { error: `Запрещённый переход: ${booking.status} → ${targetStatus} (роль: ${role})` },
        { status: 400 }
      );
    }

    // CAS: конкурентный переход не перетирается, а возвращает 409
    const updatePayload: Record<string, unknown> = {
      status: targetStatus,
      updated_at: new Date().toISOString(),
    };
    if (comment) updatePayload.comment = comment;

    const { data: updatedRows, error: updateError } = await supabaseAdmin
      .from("service_bookings")
      .update(updatePayload)
      .eq("id", bookingId)
      .eq("status", booking.status)
      .select();

    if (updateError) {
      console.error("[services/bookings/:id] update error:", updateError.message);
      return NextResponse.json({ error: "Не удалось обновить бронь" }, { status: 500 });
    }
    if (!updatedRows || updatedRows.length === 0) {
      return NextResponse.json(
        { error: "Статус брони изменился, обновите страницу и повторите" },
        { status: 409 }
      );
    }

    // n8n: service.booking.status_changed (fail-safe, после успешной записи)
    void emitEvent("service.booking.status_changed", {
      bookingId,
      from: booking.status,
      to: targetStatus,
      actorId: user.id,
      actorRole: role,
    }).catch(() => {});

    return NextResponse.json({
      booking: updatedRows[0],
      transition: { from: booking.status, to: targetStatus },
    });
  } catch (error: unknown) {
    console.error(
      "[services/bookings/:id] PATCH unexpected:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 });
  }
}
