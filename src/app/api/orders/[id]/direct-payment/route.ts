/**
 * GET  /api/orders/:id/direct-payment — данные прямого платежа по заказу.
 * POST /api/orders/:id/direct-payment — действия над прямым платежом (маршрут Б).
 *
 * Роли и действия:
 *   • GET    — покупатель-владелец, кондитер-исполнитель, админ.
 *   • POST confirm          — ТОЛЬКО кондитер: awaiting_payment → confirmed.
 *     Фиксирует ЗАЯВЛЕНИЕ кондитера о получении денег. Это НЕ банковская
 *     сверка и не платформенная транзакция. orders.payment_status переводится
 *     CAS'ом pending → succeeded ТОЛЬКО для orders.payment_method='direct' —
 *     прямой платёж НЕ попадает в эскроу ('escrow'), НЕ становится выплатой
 *     платформы ('released') и НЕ увеличивает баланс платформы.
 *   • POST dispute          — покупатель ИЛИ кондитер: → disputed (спор).
 *   • POST resolve_dispute  — админ: disputed → confirmed | cancelled (+note).
 *     cancelled → orders.payment_status='cancelled' (только для direct-заказа).
 *
 * Идемпотентность: повторный confirm уже подтверждённого → 200 alreadyConfirmed;
 * переходы через CAS (.eq("status", ...)) — конкурентные действия дают 409.
 *
 * Auth: соответствие роли и стороны заказа (RBAC + владение).
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/auth";
import { safeJsonBody, HttpError, handleRouteError } from "@/lib/http-helpers";

export const runtime = "nodejs";

interface RouteParams { params: Promise<{ id: string }>; }

const MAX_TEXT = 500;

const DIRECT_ACTIONS = ["confirm", "dispute", "resolve_dispute"] as const;
type DirectAction = (typeof DIRECT_ACTIONS)[number];

function isAdminUser(user: { roles: string[] }): boolean {
  return user.roles.includes("ADMIN") || user.roles.includes("SUPER_ADMIN");
}

export async function GET(req: NextRequest, { params }: RouteParams): Promise<NextResponse> {
  try {
    const { id: orderId } = await params;
    const user = await getUserFromRequest(req);
    if (!user) throw new HttpError(401, "Не авторизован");

    const { data: order } = await supabaseAdmin
      .from("orders")
      .select("id, number, status, total, user_id, confectioner_id, payment_method, payment_status")
      .eq("id", orderId)
      .maybeSingle();
    if (!order) throw new HttpError(404, "Заказ не найден");

    const admin = isAdminUser(user);
    const isBuyer = order.user_id === user.id;
    const isConfectioner = order.confectioner_id === user.id;
    if (!isBuyer && !isConfectioner && !admin) {
      throw new HttpError(403, "Нет доступа к этому заказу");
    }

    const { data: dp } = await supabaseAdmin
      .from("direct_payments")
      .select("*")
      .eq("order_id", orderId)
      .maybeSingle();

    return NextResponse.json({
      order: {
        id: order.id,
        number: order.number,
        status: order.status,
        total: order.total,
        paymentMethod: order.payment_method,
        paymentStatus: order.payment_status,
      },
      directPayment: dp
        ? {
            id: dp.id,
            amount: dp.amount,
            method: dp.method,
            status: dp.status,
            destination: dp.destination_snapshot,
            paymentPurpose: dp.payment_purpose,
            buyerNote: dp.buyer_note,
            disputeReason: dp.dispute_reason,
            resolutionNote: dp.resolution_note,
            confirmedAt: dp.confirmed_at,
            createdAt: dp.created_at,
          }
        : null,
      viewer: { isBuyer, isConfectioner, isAdmin: admin },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(req: NextRequest, { params }: RouteParams): Promise<NextResponse> {
  try {
    const { id: orderId } = await params;
    const user = await getUserFromRequest(req);
    if (!user) throw new HttpError(401, "Не авторизован");

    const { data: body, error: bodyError } = await safeJsonBody(req);
    if (bodyError || !body || typeof body !== "object" || Array.isArray(body)) {
      throw new HttpError(400, "Некорректное тело запроса");
    }
    const action = (body as { action?: string }).action as DirectAction | undefined;
    if (!action || !DIRECT_ACTIONS.includes(action)) {
      throw new HttpError(400, "action должен быть одним из: confirm, dispute, resolve_dispute");
    }

    const { data: order } = await supabaseAdmin
      .from("orders")
      .select("id, number, status, user_id, confectioner_id, payment_method, payment_status")
      .eq("id", orderId)
      .maybeSingle();
    if (!order) throw new HttpError(404, "Заказ не найден");

    // Прямой платёж существует только у direct-заказов.
    if (order.payment_method !== "direct") {
      throw new HttpError(422, "Заказ не использует прямой платёж кондитеру");
    }

    const admin = isAdminUser(user);
    const isBuyer = order.user_id === user.id;
    const isConfectioner = order.confectioner_id === user.id;

    const { data: dp } = await supabaseAdmin
      .from("direct_payments")
      .select("id, status")
      .eq("order_id", orderId)
      .maybeSingle();
    if (!dp) throw new HttpError(404, "Прямой платёж по заказу не найден");

    const now = new Date().toISOString();

    if (action === "confirm") {
      if (!isConfectioner) throw new HttpError(403, "Подтвердить получение может только кондитер заказа");

      // Идемпотентность: уже подтверждён → мягкий ответ.
      if (dp.status === "confirmed") {
        return NextResponse.json({ ok: true, alreadyConfirmed: true, status: "confirmed" });
      }
      if (dp.status !== "awaiting_payment") {
        throw new HttpError(409, `Нельзя подтвердить платёж в статусе «${dp.status}»`);
      }

      // CAS: только один конкурентный confirm завершит переход.
      const { data: updated, error: casError } = await supabaseAdmin
        .from("direct_payments")
        .update({ status: "confirmed", confirmed_at: now, confirmed_by: user.id, updated_at: now })
        .eq("id", dp.id)
        .eq("status", "awaiting_payment")
        .select("id")
        .maybeSingle();
      if (casError || !updated) throw new HttpError(409, "Платёж уже изменён — обновите данные");

      // Денежная машина заказа: pending → succeeded ТОЛЬКО для direct-заказа.
      // НЕ 'escrow' (эскроу платформы) и НЕ 'released' (выплата платформы).
      await supabaseAdmin
        .from("orders")
        .update({ payment_status: "succeeded" })
        .eq("id", orderId)
        .eq("payment_method", "direct")
        .eq("payment_status", "pending");

      // Timeline: «Оплата получена» для маршрута Б (прямой платёж, fail-safe).
      try {
        const { recordEvent } = await import("@/lib/ops/events");
        void recordEvent("order.paid", {
          entityType: "order",
          entityId: orderId,
          actorId: user.id,
          dedupKey: `order-paid-direct:${orderId}`,
          payload: { provider: "direct", dpId: dp.id },
        });
      } catch {}

      // Уведомление покупателю — неблокирующее.
      try {
        const { invokeInternalEdgeFunction } = await import("@/lib/supabase/edge-functions");
        await invokeInternalEdgeFunction("send-notification", {
          type: "direct_payment_confirmed",
          orderId: order.number,
          customer: order.user_id,
        });
      } catch {
        // Ошибка уведомления не влияет на платёжный статус.
      }

      return NextResponse.json({
        ok: true,
        status: "confirmed",
        disclaimer:
          "Зафиксировано заявление кондитера о получении платежа. Это не банковская сверка и не платформенная транзакция.",
      });
    }

    if (action === "dispute") {
      if (!isBuyer && !isConfectioner) {
        throw new HttpError(403, "Открыть спор может покупатель или кондитер заказа");
      }
      if (dp.status === "disputed" || dp.status === "cancelled") {
        throw new HttpError(409, "Спор уже открыт или платёж отменён");
      }

      const reason = String((body as { reason?: string }).reason ?? "").trim();
      if (!reason) throw new HttpError(422, "Опишите причину спора");
      if (reason.length > MAX_TEXT) throw new HttpError(422, "Причина не длиннее 500 символов");

      const fromStatuses = ["awaiting_payment", "confirmed"];
      const { data: updated, error: casError } = await supabaseAdmin
        .from("direct_payments")
        .update({ status: "disputed", dispute_reason: reason, updated_at: now })
        .eq("id", dp.id)
        .in("status", fromStatuses)
        .select("id")
        .maybeSingle();
      if (casError || !updated) throw new HttpError(409, "Платёж уже изменён — обновите данные");

      // Timeline: «Открыт спор по оплате» (fail-safe).
      try {
        const { recordEvent } = await import("@/lib/ops/events");
        void recordEvent("order.payment_disputed", {
          entityType: "order",
          entityId: orderId,
          actorId: user.id,
          dedupKey: `order-pay-disputed:${dp.id}`,
          payload: { reason: reason.slice(0, 200), by: isBuyer ? "customer" : "confectioner" },
        });
      } catch {}

      return NextResponse.json({ ok: true, status: "disputed" });
    }

    // action === "resolve_dispute"
    if (!admin) throw new HttpError(403, "Разрешить спор может только администратор");
    if (dp.status !== "disputed") throw new HttpError(409, "Нет открытого спора по этому платежу");

    const resolution = String((body as { resolution?: string }).resolution ?? "");
    if (resolution !== "confirmed" && resolution !== "cancelled") {
      throw new HttpError(422, "resolution должен быть confirmed или cancelled");
    }
    const note = String((body as { note?: string }).note ?? "").trim();
    if (note.length > MAX_TEXT) throw new HttpError(422, "Комментарий не длиннее 500 символов");

    const { data: updated, error: casError } = await supabaseAdmin
      .from("direct_payments")
      .update({
        status: resolution,
        resolution_note: note || null,
        resolved_at: now,
        confirmed_at: resolution === "confirmed" ? now : null,
        confirmed_by: resolution === "confirmed" ? user.id : null,
        updated_at: now,
      })
      .eq("id", dp.id)
      .eq("status", "disputed")
      .select("id")
      .maybeSingle();
    if (casError || !updated) throw new HttpError(409, "Спор уже разрешён");

    if (resolution === "cancelled") {
      await supabaseAdmin
        .from("orders")
        .update({ payment_status: "cancelled" })
        .eq("id", orderId)
        .eq("payment_method", "direct")
        .eq("payment_status", "pending");
    }

    // Timeline: «Спор по оплате разрешён» (fail-safe).
    try {
      const { recordEvent } = await import("@/lib/ops/events");
      void recordEvent("order.payment_dispute_resolved", {
        entityType: "order",
        entityId: orderId,
        actorId: user.id,
        dedupKey: `order-pay-resolved:${dp.id}`,
        payload: { resolution, note: note || null },
      });
    } catch {}

    return NextResponse.json({ ok: true, status: resolution });
  } catch (error) {
    return handleRouteError(error);
  }
}
