/**
 * GET /api/confectioner/direct-payments — журнал прямых платежей кондитера
 * (маршрут Б: деньги получает кондитер напрямую, мимо контура платформы).
 *
 * Возвращает список прямых платежей по заказам кондитера с реквизитами-снимком,
 * статусами и данными заказа. Подтверждение/спор — через
 * POST /api/orders/:id/direct-payment.
 *
 * Auth: CONFECTIONER
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/auth";
import { requireRole } from "@/lib/role-guards";
import { HttpError, handleRouteError } from "@/lib/http-helpers";

export const runtime = "nodejs";

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(request);
    if (!user) throw new HttpError(401, "Не авторизован");
    const guard = await requireRole(user.id, "CONFECTIONER");
    if (guard) return new NextResponse(guard.body, { status: guard.status, headers: guard.headers });

    const { searchParams } = new URL(request.url);
    const limitParam = Number(searchParams.get("limit") ?? "50");
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(1, limitParam), 100) : 50;

    // Локальный PostgREST-шим не поддерживает embedded-ресурсы (orders!inner)
    // — делаем два запроса и склеиваем в коде.
    const { data: dpRows, error: dpError } = await supabaseAdmin
      .from("direct_payments")
      .select(
        "id, order_id, amount, method, status, destination_snapshot, payment_purpose, " +
          "buyer_note, dispute_reason, resolution_note, confirmed_at, created_at, " +
          "claimed_at, claim_note, claim_attempts, rejected_at, reject_reason"
      )
      .eq("confectioner_user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (dpError) {
      console.error("[confectioner/direct-payments] GET error:", dpError.message);
      throw new HttpError(500, "Не удалось получить журнал прямых платежей");
    }

    const rowsRaw = (dpRows ?? []) as unknown as Array<Record<string, unknown>>;
    const orderIds = Array.from(
      new Set(rowsRaw.map((r) => String(r.order_id)).filter(Boolean))
    );
    const ordersMap = new Map<
      string,
      { number?: string; status?: string; total?: number }
    >();
    if (orderIds.length > 0) {
      const { data: ordersRows } = await supabaseAdmin
        .from("orders")
        .select("id, number, status, total")
        .in("id", orderIds);
      for (const o of ((ordersRows ?? []) as unknown as Array<Record<string, unknown>>)) {
        ordersMap.set(String(o.id), {
          number: (o.number as string) ?? undefined,
          status: (o.status as string) ?? undefined,
          total: (o.total as number) ?? undefined,
        });
      }
    }

    const rows = rowsRaw.map((row) => {
      const order = ordersMap.get(String(row.order_id)) ?? null;
      return {
        id: row.id,
        orderId: row.order_id,
        orderNumber: order?.number ?? null,
        orderStatus: order?.status ?? null,
        orderTotal: order?.total ?? null,
        amount: row.amount,
        method: row.method,
        status: row.status,
        destination: row.destination_snapshot ?? {},
        paymentPurpose: row.payment_purpose,
        buyerNote: row.buyer_note,
        disputeReason: row.dispute_reason,
        resolutionNote: row.resolution_note,
        confirmedAt: row.confirmed_at,
        claimedAt: row.claimed_at ?? null,
        claimNote: row.claim_note ?? null,
        rejectedAt: row.rejected_at ?? null,
        rejectReason: row.reject_reason ?? null,
        createdAt: row.created_at,
      };
    });

    return NextResponse.json({
      payments: rows,
      note: "Подтверждение кондитером фиксирует заявление о получении денег; это не банковская сверка.",
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
