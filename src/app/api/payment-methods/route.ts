/**
 * GET /api/payment-methods — публичная информация о доступных способах оплаты.
 *
 * ЭТАП 1 (модель владельца, 2026-12-08): платформа НЕ участник движения денег.
 * Для НОВЫХ заказов доступен только прямой расчёт «покупатель → кондитер»:
 *   • yookassa — жёстко false на уровне ПРИЛОЖЕНИЯ (не БД): checkout не создаёт
 *     provider-платежи (вызов createPayment удалён из POST /api/checkout), а
 *     legacy-контур YooKassa остаётся только для ранее созданных платежей
 *     (webhook, payment/create-ретрай, refund). site_settings НЕ меняются —
 *     админские переключатели legacy-контура сохраняются как есть.
 *   • direct/bankTransfer — из site_settings (админский kill-switch остаётся:
 *     оба false → чекаут вернёт 422 «Прямые платежи отключены»).
 *
 * Финальное решение о доступности прямого платежа принимает POST /api/checkout
 * (учитывает согласие конкретного кондитера и его реквизиты) — этот эндпоинт
 * нужен только для показа/скрытия опции в UI.
 */
import { NextResponse } from "next/server";
import { getPaymentMethodsConfig } from "@/lib/payment-methods";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  const config = await getPaymentMethodsConfig();
  return NextResponse.json({
    // Этап 1: онлайн-оплата через платформу недоступна для новых заказов
    // (платформа не участник расчётов). Legacy-платежи обслуживаются отдельно.
    yookassa: false,
    direct: config.direct,
    bankTransfer: config.bankTransfer,
  });
}
