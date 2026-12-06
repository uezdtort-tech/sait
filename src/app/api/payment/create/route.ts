/**
 * POST /api/payment/create — создание платежа через YooKassa.
 *
 * Тело: { orderId, installmentPlanId? }
 * Возвращает: { paymentUrl, paymentId }
 *
 * Auth: AUTHENTICATED
 * Rate limit: 5 запросов/мин с IP
 *
 * P0 (pay0-2):
 *  - запись в payments только в СУЩЕСТВУЮЩИЕ колонки (миграция 0002:
 *    order_id, yookassa_payment_id, amount, currency, status, method,
 *    metadata) — раньше писались несуществующие user_id/gateway_txn_id/
 *    gateway_response, а ошибка insert не проверялась → платежи молча
 *    не сохранялись и webhook не мог их найти;
 *  - дедупликация по yookassa_payment_id (детерминированный
 *    Idempotence-Key в lib возвращает тот же платёж при ретрае);
 *  - блокировка повторной оплаты по валидным статусам (статуса "paid"
 *    не существует в enum payment_status);
 *  - суммы в рублях (orders.total — рубли).
 */
import { NextRequest, NextResponse } from "next/server";
import { APP_URL } from "@/lib/app-url";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/auth";
import { createPayment, isYookassaConfigured } from "@/lib/yookassa";
import { enforceRateLimit, getClientIP, RATE_LIMITS } from "@/lib/rate-limit";
import { handleRouteError } from "@/lib/http-helpers";

export const runtime = "nodejs";

// Статусы, означающие «деньги уже получены» (enum payment_status:
// pending | waiting_for_capture | succeeded | escrow | released | cancelled | refunded)
const PAID_ORDER_STATUSES = new Set(["escrow", "succeeded", "released"]);

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const ip = getClientIP(request);
    const blocked = await enforceRateLimit(
      request,
      `payment-create:${ip}`,
      RATE_LIMITS.payment.limit,
      RATE_LIMITS.payment.windowMs
    );
    if (blocked) return blocked as unknown as NextResponse;

    const user = await getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 });

    const body = (await request.json().catch(() => null)) as {
      orderId?: unknown;
      installmentPlanId?: unknown;
    } | null;

    const orderId = typeof body?.orderId === "string" ? body.orderId : "";
    const installmentPlanId =
      typeof body?.installmentPlanId === "string" ? body.installmentPlanId : undefined;

    if (!orderId) {
      return NextResponse.json({ error: "orderId обязателен" }, { status: 400 });
    }

    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select("id, number, total, user_id, payment_status, status, payment_method")
      .eq("id", orderId)
      .maybeSingle();

    if (error || !order) return NextResponse.json({ error: "Заказ не найден" }, { status: 404 });
    if (order.user_id !== user.id) return NextResponse.json({ error: "Нет доступа" }, { status: 403 });
    // Маршрут Б: прямой платёж не идёт через YooKassa-повтор — деньги
    // переводятся кондитеру по реквизитам, подтверждение — кондитером.
    if (order.payment_method === "direct") {
      return NextResponse.json(
        { error: "Этот заказ оплачивается напрямую кондитеру — реквизиты на странице заказа" },
        { status: 422 }
      );
    }
    if (PAID_ORDER_STATUSES.has(order.payment_status)) {
      return NextResponse.json({ error: "Заказ уже оплачен" }, { status: 400 });
    }
    // P1.1 §2: отменённый/возвращённый заказ не оплачивается повторно —
    // webhook перевёл бы его в escrow при статусе CANCELLED и деньги «зависли» бы
    // вне выплаты (escrow-release пропускает CANCELLED).
    if (order.status === "CANCELLED" || order.payment_status === "refunded") {
      return NextResponse.json(
        { error: "Заказ отменён — оплата невозможна" },
        { status: 400 }
      );
    }

    // P1.1: новое поколение попытки оплаты после отмены. Отменённый платёж
    // в течение 24 ч YooKassa вернёт по старому Idempotence-Key как есть
    // (мёртвый confirmation_url) — суффикс «:N» открывает новую попытку,
    // сохраняя идемпотентность ретраев внутри поколения.
    const { data: priorPayments } = await supabaseAdmin
      .from("payments")
      .select("status")
      .eq("order_id", orderId);
    const priorRows = (priorPayments as { status: string }[] | null) ?? [];
    const hasCancelledAttempt = priorRows.some((p) => p.status === "cancelled");
    const idempotenceKeySuffix = hasCancelledAttempt ? `:${priorRows.length}` : undefined;

    const appUrl = APP_URL;

    if (!isYookassaConfigured()) {
      // P1: повторная оплата из кабинета/success. Вне production отдаём
      // MOCK-ШЛЮЗ /checkout/pay/{orderId} вместо 503 — иначе «оплатить позже»
      // из кабинета в dev невозможна. Мок-платёж получает реальную строку в
      // payments (yookassa_payment_id = mock_*) и проводится через НАСТОЯЩИЙ
      // webhook-конвейер (/api/payment/mock-confirm → /api/payment/webhook):
      // escrow, financial_ledger, уведомления работают так же, как в бою.
      // В production жёсткий 503: без шлюза деньги не имитируем.
      if (process.env.NODE_ENV !== "production") {
        const mockPaymentId = `mock_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

        // Идемпотентность мок-попытки: переиспользуем последний pending-платёж
        // заказа (перезаписываем его mock-id), иначе создаём новую строку.
        const { data: latestPayment } = await supabaseAdmin
          .from("payments")
          .select("id, status")
          .eq("order_id", orderId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (latestPayment && latestPayment.status === "pending") {
          const { error: mockUpdErr } = await supabaseAdmin
            .from("payments")
            .update({
              yookassa_payment_id: mockPaymentId,
              amount: Number(order.total),
              metadata: {
                confirmation_url: `/checkout/pay/${orderId}`,
                route: "mock_gateway",
              },
            })
            .eq("id", latestPayment.id);
          if (mockUpdErr) {
            console.error("[payment/create] mock payments update failed:", mockUpdErr.message);
          }
        } else {
          const { error: mockInsErr } = await supabaseAdmin.from("payments").insert({
            order_id: orderId,
            yookassa_payment_id: mockPaymentId,
            amount: Number(order.total),
            currency: "RUB",
            status: "pending",
            method: "yookassa",
            metadata: {
              confirmation_url: `/checkout/pay/${orderId}`,
              route: "mock_gateway",
            },
          });
          if (mockInsErr) {
            console.error("[payment/create] mock payments insert failed:", mockInsErr.message);
          }
        }

        return NextResponse.json({
          paymentUrl: `/checkout/pay/${orderId}`,
          paymentId: mockPaymentId,
          isStub: true,
        });
      }
      return NextResponse.json({ error: "Платёжный шлюз не настроен" }, { status: 503 });
    }

    const paymentResult = await createPayment({
      amount: Number(order.total), // рубли
      description: `Заказ ${order.number || orderId}`,
      // P1.1: возврат после оплаты — на страницу success (параметр order=
      // страницы чекаута раньше нигде не читался).
      returnUrl: `${appUrl}/checkout/success?orderId=${orderId}`,
      orderId,
      metadata: installmentPlanId ? { installmentPlanId } : undefined,
      idempotenceKeySuffix,
    });

    if (!paymentResult?.success || !paymentResult.payment?.confirmation?.confirmation_url) {
      return NextResponse.json({ error: "Не удалось создать платёж" }, { status: 502 });
    }

    const yookassaPaymentId = paymentResult.payment.id;

    // Идемпотентная запись в БД: ретрай с тем же Idempotence-Key вернёт
    // тот же платёж провайдера — не создаём дубликат строки.
    const { data: existingPayment } = await supabaseAdmin
      .from("payments")
      .select("id")
      .eq("yookassa_payment_id", yookassaPaymentId)
      .maybeSingle();

    if (!existingPayment) {
      // Только колонки, существующие в миграции 0002; ошибка ОБЯЗАТЕЛЬНО
      // проверяется (раньше insert падал молча).
      // PAY-1: upsert по yookassa_payment_id (UNIQUE, 0002) — гонка двух
      // параллельных запросов даёт одну строку без unique-violation шума.
      const { error: insertErr } = await supabaseAdmin
        .from("payments")
        .upsert(
          {
            order_id: orderId,
            yookassa_payment_id: yookassaPaymentId,
            amount: Number(order.total), // рубли
            currency: "RUB",
            status: "pending",
            method: "yookassa",
            metadata: {
              confirmation_url: paymentResult.payment.confirmation.confirmation_url,
              installment_plan_id: installmentPlanId ?? null,
            },
          },
          { onConflict: "yookassa_payment_id", ignoreDuplicates: true }
        );

      if (insertErr) {
        // Платёж уже создан у провайдера, но без локальной строки мы не
        // можем безопасно принять webhook и провести сверку/учёт. Не выдаём
        // confirmation_url покупателю: платёж останется неподтверждённым,
        // запрос можно безопасно повторить с тем же Idempotence-Key.
        console.error("[payment/create] payments insert failed:", insertErr.message);
        return NextResponse.json(
          { error: "Не удалось сохранить платёж. Повторите попытку позже." },
          { status: 503 }
        );
      }
    }

    // Заказ переводится в pending только после подтверждённой записи платежа.
    // Если обновление заказа не удалось, не выдаём ссылку на оплату: иначе
    // webhook может прийти при рассинхронизации заказа и платежа.
    const { error: orderUpdErr } = await supabaseAdmin
      .from("orders")
      .update({ payment_status: "pending" })
      .eq("id", orderId);
    if (orderUpdErr) {
      console.error("[payment/create] orders payment_status update failed:", orderUpdErr.message);
      return NextResponse.json(
        { error: "Не удалось подготовить заказ к оплате. Повторите попытку позже." },
        { status: 503 }
      );
    }

    return NextResponse.json({
      paymentUrl: paymentResult.payment.confirmation.confirmation_url,
      paymentId: yookassaPaymentId,
    });
  } catch (error) {
    // DEPLOY-01 §3: неожиданные ошибки — в единый журнал (captureServerError),
    // detail наружу не отдаём (утечка внутренностей)
    return handleRouteError(error, {
      route: "/api/payment/create",
      component: "payments",
      requestId: request.headers.get("x-request-id") ?? undefined,
    });
  }
}
