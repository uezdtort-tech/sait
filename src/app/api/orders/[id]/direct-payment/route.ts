/**
 * GET  /api/orders/:id/direct-payment — данные прямого платежа по заказу.
 * POST /api/orders/:id/direct-payment — действия над прямым платежом (этап 1).
 *
 * ЭТАП 1 (модель владельца): платформа НЕ участник движения денег. Стороны
 * рассчитываются напрямую; приложение фиксирует только заявления сторон.
 *
 * Жизненный цикл прямого платежа:
 *   awaiting_payment --(mark_paid: покупатель «Я оплатил»)--> payment_claimed
 *   payment_claimed  --(reject_claim: кондитер не подтвердил получение)--> awaiting_payment
 *                      — расхождение статусов: заказ ОСТАЁТСЯ на согласовании,
 *                        НЕ объявляется оплаченным автоматически;
 *   awaiting_payment | payment_claimed --(confirm: кондитер подтвердил
 *                      фактическое получение)--> confirmed
 *                      → только теперь orders.payment_status: pending → succeeded
 *                        (CAS, только для direct-заказа; НЕ 'escrow', НЕ
 *                        'released' — guard-триггер 0103 блокирует на уровне БД)
 *                      → открывается производство (гейты PENDING→CONFIRMED).
 *
 * Роли и действия:
 *   • GET    — покупатель-владелец, кондитер-исполнитель, админ.
 *   • mark_paid        — ТОЛЬКО покупатель: awaiting_payment → payment_claimed.
 *   • reject_claim     — ТОЛЬКО кондитер: payment_claimed → awaiting_payment.
 *   • confirm          — ТОЛЬКО кондитер: awaiting_payment|payment_claimed → confirmed.
 *     Фиксирует ЗАЯВЛЕНИЕ кондитера о получении денег (не банковская сверка).
 *   • dispute          — покупатель ИЛИ кондитер: → disputed (спор).
 *   • resolve_dispute  — админ: disputed → confirmed | cancelled (+note).
 *     cancelled → orders.payment_status='cancelled' (только для direct-заказа).
 *
 * Идемпотентность: повторный mark_paid/confirm уже-переведённого → 200
 * already*; переходы через CAS (.eq/.in статус) — конкурентные действия дают 409;
 * direct_payments UNIQUE(order_id) — один платёж на заказ (0093).
 *
 * Этап 1: журнал платформы, баланс и выплаты платформы из этого роута НЕ
 * затрагиваются ни при каком действии. Отметка покупателя — заявление,
 * НЕ банковская сверка; оплаченным заказ объявляет только кондитер.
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

const DIRECT_ACTIONS = ["mark_paid", "reject_claim", "confirm", "dispute", "resolve_dispute"] as const;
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
            claimedAt: dp.claimed_at ?? null,
            claimNote: dp.claim_note ?? null,
            claimAttempts: dp.claim_attempts ?? 0,
            rejectedAt: dp.rejected_at ?? null,
            rejectReason: dp.reject_reason ?? null,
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
      throw new HttpError(
        400,
        "action должен быть одним из: mark_paid, reject_claim, confirm, dispute, resolve_dispute"
      );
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
      .select("id, status, claim_attempts")
      .eq("order_id", orderId)
      .maybeSingle();
    if (!dp) throw new HttpError(404, "Прямой платёж по заказу не найден");

    const now = new Date().toISOString();

    // ===== mark_paid: покупатель отметил «Я оплатил» (Этап 1) =====
    // ТОЛЬКО заявление покупателя: payment_status заказа НЕ меняется, заказ
    // НЕ объявляется оплаченным — подтверждение получения даёт кондитер.
    if (action === "mark_paid") {
      if (!isBuyer) {
        throw new HttpError(403, "Отметить оплату может только покупатель заказа");
      }
      if (order.status === "CANCELLED" || order.status === "COMPLETED") {
        throw new HttpError(409, `Заказ в статусе «${order.status}» — отметка оплаты невозможна`);
      }

      // Идемпотентность: уже отметил → мягкий ответ.
      if (dp.status === "payment_claimed") {
        return NextResponse.json({ ok: true, alreadyClaimed: true, status: "payment_claimed" });
      }
      if (dp.status === "confirmed") {
        return NextResponse.json({ ok: true, alreadyConfirmed: true, status: "confirmed" });
      }
      if (dp.status !== "awaiting_payment") {
        throw new HttpError(409, `Нельзя отметить оплату в статусе «${dp.status}»`);
      }

      const claimNote = String((body as { note?: string }).note ?? "").trim();
      if (claimNote.length > MAX_TEXT) {
        throw new HttpError(422, "Комментарий не длиннее 500 символов");
      }

      const nextAttempts = (dp.claim_attempts ?? 0) + 1;
      // CAS: только одна отметка переведёт статус (конкурентные — 409).
      const { data: updated, error: casError } = await supabaseAdmin
        .from("direct_payments")
        .update({
          status: "payment_claimed",
          claimed_at: now,
          claim_note: claimNote || null,
          claim_attempts: nextAttempts,
          updated_at: now,
        })
        .eq("id", dp.id)
        .eq("status", "awaiting_payment")
        .select("id")
        .maybeSingle();
      if (casError || !updated) throw new HttpError(409, "Платёж уже изменён — обновите данные");

      // Timeline: «Покупатель отметил оплату» (fail-safe). Дедуп по номеру
      // попытки: повторная отметка после reject_claim — новое событие.
      try {
        const { recordEvent } = await import("@/lib/ops/events");
        void recordEvent("order.payment_claimed", {
          entityType: "order",
          entityId: orderId,
          actorId: user.id,
          dedupKey: `order-pay-claimed:${dp.id}:${nextAttempts}`,
          payload: { attempt: nextAttempts, note: claimNote ? claimNote.slice(0, 200) : null },
        });
      } catch {}

      // Уведомление кондитеру — неблокирующее.
      try {
        const { invokeInternalEdgeFunction } = await import("@/lib/supabase/edge-functions");
        await invokeInternalEdgeFunction("send-notification", {
          type: "direct_payment_claimed",
          orderId: order.number,
          customer: order.confectioner_id,
        });
      } catch {
        // Ошибка уведомления не влияет на статус.
      }

      return NextResponse.json({
        ok: true,
        status: "payment_claimed",
        disclaimer:
          "Отметка покупателя — заявление об оплате, не банковская сверка. Заказ перейдёт в производство после подтверждения кондитером.",
      });
    }

    // ===== reject_claim: кондитер не подтвердил получение (расхождение) =====
    // Заказ ОСТАЁТСЯ на согласовании (awaiting_payment): не оплачен и не отменён.
    if (action === "reject_claim") {
      if (!isConfectioner) {
        throw new HttpError(403, "Отклонить отметку может только кондитер заказа");
      }
      if (dp.status !== "payment_claimed") {
        throw new HttpError(409, `Нет отметки об оплате для отклонения (статус «${dp.status}»)`);
      }

      const rejectReason = String((body as { reason?: string }).reason ?? "").trim();
      if (rejectReason.length > MAX_TEXT) {
        throw new HttpError(422, "Причина не длиннее 500 символов");
      }

      // CAS: только одно отклонение; попытка = текущая (claim_attempts не меняем).
      const { data: updated, error: casError } = await supabaseAdmin
        .from("direct_payments")
        .update({
          status: "awaiting_payment",
          rejected_at: now,
          reject_reason: rejectReason || null,
          updated_at: now,
        })
        .eq("id", dp.id)
        .eq("status", "payment_claimed")
        .select("id")
        .maybeSingle();
      if (casError || !updated) throw new HttpError(409, "Платёж уже изменён — обновите данные");

      // Timeline: «Отметка об оплате отклонена» (fail-safe).
      try {
        const { recordEvent } = await import("@/lib/ops/events");
        void recordEvent("order.payment_claim_rejected", {
          entityType: "order",
          entityId: orderId,
          actorId: user.id,
          dedupKey: `order-pay-claim-rejected:${dp.id}:${dp.claim_attempts ?? 1}`,
          payload: { reason: rejectReason ? rejectReason.slice(0, 200) : null },
        });
      } catch {}

      // Уведомление покупателю — неблокирующее.
      try {
        const { invokeInternalEdgeFunction } = await import("@/lib/supabase/edge-functions");
        await invokeInternalEdgeFunction("send-notification", {
          type: "direct_payment_claim_rejected",
          orderId: order.number,
          customer: order.user_id,
        });
      } catch {
        // Ошибка уведомления не влияет на статус.
      }

      return NextResponse.json({
        ok: true,
        status: "awaiting_payment",
        disclaimer:
          "Отметка отклонена — заказ остаётся на согласовании до подтверждения фактического получения. Покупатель может уточнить перевод и отметить оплату повторно.",
      });
    }

    if (action === "confirm") {
      if (!isConfectioner) throw new HttpError(403, "Подтвердить получение может только кондитер заказа");

      // Идемпотентность: уже подтверждён → мягкий ответ.
      if (dp.status === "confirmed") {
        return NextResponse.json({ ok: true, alreadyConfirmed: true, status: "confirmed" });
      }
      if (dp.status !== "awaiting_payment" && dp.status !== "payment_claimed") {
        throw new HttpError(409, `Нельзя подтвердить платёж в статусе «${dp.status}»`);
      }

      // CAS: только один конкурентный confirm завершит переход.
      const { data: updated, error: casError } = await supabaseAdmin
        .from("direct_payments")
        .update({
          status: "confirmed",
          confirmed_at: now,
          confirmed_by: user.id,
          updated_at: now,
        })
        .eq("id", dp.id)
        .in("status", ["awaiting_payment", "payment_claimed"])
        .select("id")
        .maybeSingle();
      if (casError || !updated) throw new HttpError(409, "Платёж уже изменён — обновите данные");

      // Денежная машина заказа: pending → succeeded ТОЛЬКО для direct-заказа.
      // НЕ 'escrow' (эскроу платформы) и НЕ 'released' (выплата платформы) —
      // guard-триггер 0103 запрещает эти статусы для direct на уровне БД.
      await supabaseAdmin
        .from("orders")
        .update({ payment_status: "succeeded" })
        .eq("id", orderId)
        .eq("payment_method", "direct")
        .eq("payment_status", "pending");

      // Timeline: «Оплата получена» (прямой платёж, fail-safe).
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

      const fromStatuses = ["awaiting_payment", "payment_claimed", "confirmed"];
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
