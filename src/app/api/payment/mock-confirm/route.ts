/**
 * POST /api/payment/mock-confirm — DEV-ONLY заглушка платёжного шлюза YooKassa.
 *
 * Креативная часть мок-маршрута (указание владельца: «установи их под заглушку»):
 * страница-заглушка /checkout/pay/{orderId} вызывает этот эндпоинт, а он
 * генерирует СОБЫТИЕ провайдера и отправляет его в НАСТОЯЩИЙ
 * /api/payment/webhook. В результате dev-сценарий проходит тот же конвейер,
 * что и боевой: verifyEventWithProvider → идемпотентность → escrow →
 * financial_ledger → уведомления → бонусы лояльности.
 *
 * Границы безопасности:
 *  - В production эндпоинт не существует (404) — фиктивная оплата невозможна
 *    (см. payment-prod-guard и PAY-1).
 *  - Auth: только владелец заказа может подтвердить/отменить СВОЙ мок-платёж.
 *  - Rate limit: как у payment-create (5/мин) — мок-шлюз имитирует «улицу».
 *  - CSRF: POST /api/* защищён proxy.ts (x-csrf-token), клиент использует csrfFetch.
 *
 * Тело: { orderId: string, action: "succeed" | "cancel" }
 * Ответ: { ok: true, applied: "succeeded" | "canceled", webhookStatus: number }
 */
import { NextRequest, NextResponse } from "next/server";
import { APP_URL } from "@/lib/app-url";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/auth";
import { enforceRateLimit, getClientIP, RATE_LIMITS } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: NextRequest): Promise<NextResponse> {
  // Мок-шлюз существует ТОЛЬКО вне production: в боевом контуре URL не выдаётся
  // ни одним маршрутом, а прямой вызов — 404.
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    const ip = getClientIP(request);
    const blocked = await enforceRateLimit(
      request,
      `payment-mock:${ip}`,
      RATE_LIMITS.payment.limit,
      RATE_LIMITS.payment.windowMs
    );
    if (blocked) return blocked as unknown as NextResponse;

    const user = await getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 });

    const body = (await request.json().catch(() => null)) as {
      orderId?: unknown;
      action?: unknown;
    } | null;

    const orderId = typeof body?.orderId === "string" ? body.orderId : "";
    const action = body?.action === "cancel" ? "cancel" : body?.action === "succeed" ? "succeed" : "";
    if (!orderId || !action) {
      return NextResponse.json(
        { error: "orderId и action (succeed|cancel) обязательны" },
        { status: 400 }
      );
    }

    const { data: order, error: orderErr } = await supabaseAdmin
      .from("orders")
      .select("id, number, total, user_id, payment_status, status, payment_method")
      .eq("id", orderId)
      .maybeSingle();

    if (orderErr || !order) return NextResponse.json({ error: "Заказ не найден" }, { status: 404 });
    if (order.user_id !== user.id) return NextResponse.json({ error: "Нет доступа" }, { status: 403 });
    if (order.payment_method === "direct") {
      return NextResponse.json(
        { error: "Прямой платёж не проходит через платёжный шлюз" },
        { status: 422 }
      );
    }
    if (["escrow", "succeeded", "released"].includes(order.payment_status)) {
      return NextResponse.json({ error: "Заказ уже оплачен" }, { status: 409 });
    }
    if (order.status === "CANCELLED" || order.payment_status === "refunded") {
      return NextResponse.json({ error: "Заказ отменён — оплата невозможна" }, { status: 409 });
    }

    // Платёжная строка должна существовать (создана /api/checkout или
    // /api/payment/create). Подхватываем последнюю — как легаси-фолбэк webhook.
    const { data: payment, error: payErr } = await supabaseAdmin
      .from("payments")
      .select("id, yookassa_payment_id, status, amount")
      .eq("order_id", orderId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (payErr || !payment) {
      return NextResponse.json(
        { error: "Платёж не найден — сначала оформите заказ" },
        { status: 409 }
      );
    }
    if (["escrow", "succeeded", "released", "refunded"].includes(payment.status)) {
      return NextResponse.json({ error: "Платёж уже завершён" }, { status: 409 });
    }

    // Гарантируем provider-id: checkout-stub мог оставить NULL — webhook
    // матчится строго по yookassa_payment_id, а dev-фолбэку нужна строка.
    let mockPaymentId = payment.yookassa_payment_id ?? "";
    if (!mockPaymentId || !mockPaymentId.startsWith("mock_")) {
      mockPaymentId = `mock_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const { error: updErr } = await supabaseAdmin
        .from("payments")
        .update({ yookassa_payment_id: mockPaymentId })
        .eq("id", payment.id);
      if (updErr) {
        console.error("[payment/mock-confirm] provider id update failed:", updErr.message);
        return NextResponse.json({ error: "Не удалось привязать мок-платёж" }, { status: 500 });
      }
    }

    // Событие провайдера в точном формате YooKassa (v3). Сумма — из заказа
    // (копейки через строку toFixed(2), как отдаёт реальный API).
    const succeeded = action === "succeed";
    const event = {
      type: "notification",
      event: succeeded ? "payment.succeeded" : "payment.canceled",
      object: {
        id: mockPaymentId,
        status: succeeded ? "succeeded" : "canceled",
        paid: succeeded,
        amount: { value: Number(order.total).toFixed(2), currency: "RUB" },
        income_amount: { value: Number(order.total).toFixed(2), currency: "RUB" },
        description: `Заказ ${order.number || orderId}`,
        metadata: { orderId },
        created_at: new Date().toISOString(),
        captured_at: succeeded ? new Date().toISOString() : undefined,
      },
    };

    // Внутренний вызов НАСТОЯЩЕГО webhook — полный боевой конвейер обработки.
    const webhookRes = await fetch(`${APP_URL}/api/payment/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(event),
    });
    const webhookBody = (await webhookRes.json().catch(() => null)) as
      | { success?: boolean; idempotent?: boolean; skipped?: string; error?: string }
      | null;

    if (!webhookRes.ok) {
      console.error(
        `[payment/mock-confirm] webhook failed (${webhookRes.status}):`,
        webhookBody?.error
      );
      return NextResponse.json(
        { error: "Webhook не принял событие — проверьте журнал сервера" },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      applied: succeeded ? "succeeded" : "canceled",
      idempotent: Boolean(webhookBody?.idempotent),
      skipped: webhookBody?.skipped ?? null,
    });
  } catch (error) {
    console.error("[payment/mock-confirm] unexpected:", error);
    return NextResponse.json({ error: "Внутренняя ошибка" }, { status: 500 });
  }
}
