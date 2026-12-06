/**
 * GET /api/payment-methods — публичная информация о доступных способах оплаты.
 *
 * Отдаёт ТОЛЬКО глобальные флаги (без секретов и без реквизитов):
 *   • yookassa     — маршрут А (оплата через платформу) включён;
 *   • direct       — маршрут Б (прямые платежи кондитеру) включён;
 *   • bankTransfer — банковский перевод включён (часть маршрута Б).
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
    yookassa: config.yookassa,
    direct: config.direct,
    bankTransfer: config.bankTransfer,
  });
}
