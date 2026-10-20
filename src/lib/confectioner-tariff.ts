/**
 * confectioner-tariff.ts — единая логика снапшота тарифа/комиссии кондитера
 * для money-path (Gate 20, G3).
 *
 * ПРОБЛЕМА (G3, P0 — деньги): витринный checkout (src/app/api/checkout) не
 * писал tariff_snapshot/commission_rate_snapshot в order, а /api/orders читал
 * тариф через confectioners.eq("id", products.confectioner_id) — промах
 * (см. ROOT CAUSE ниже). Эскроу-крон (cron/escrow-release), payouts/request и
 * payout-math получают null → DEFAULT_COMMISSION_RATE 0.15: кондитер на
 * PREMIUM (5%) систематически терял 10 п.п. выплаты.
 *
 * Канон идентичности (0034_money_path_identity.sql, «вариант A»):
 *   • products.confectioner_id / orders.confectioner_id — UUID → auth.users
 *     (ссылка на ПОЛЬЗОВАТЕЛЯ);
 *   • confectioners.id — TEXT PK бизнес-профиля ('conf_*'-cuid);
 *   • связь профиля с пользователем — confectioners.userId (UNIQUE, 0017).
 *   ⇒ профиль кондитера ищется ТОЛЬКО по .eq("userId", <auth-uuid>)
 *     (образец: src/app/api/products/route.ts:234-239; то же в
 *     cron/escrow-release и payouts/request).
 *
 * Ставки: серверная карта снапшотов (источник — прежний TARIFF_RATES из
 * /api/orders): START 15%, PROFI 10%, PREMIUM 5%, BASIC 15%, BUSINESS 8%;
 * неизвестный тариф → DEFAULT_COMMISSION_RATE (0.15) из payout-math.
 * Примечание: TARIFFS в src/lib/finance.ts — UI/витринный источник с иными
 * значениями BASIC (0.12); единая таблица тарифов — бизнес-решение PAY-2
 * (см. COMMENT в 0034). Здесь значения писателя снапшотов не меняются.
 */

import { supabaseAdmin } from "@/lib/supabase/admin";
import { DEFAULT_COMMISSION_RATE } from "@/lib/payout-math";

export { DEFAULT_COMMISSION_RATE };

/** Серверная карта «тариф → ставка комиссии» (источник снапшотов в orders). */
export const TARIFF_RATES: Record<string, number> = {
  START: 0.15,
  PROFI: 0.1,
  PREMIUM: 0.05,
  BASIC: 0.15,
  BUSINESS: 0.08,
};

/** Неизвестный/пустой тариф → дефолт 15% (тот же fallback, что в payout-math). */
export function tariffToCommissionRate(tariff: string | null | undefined): number {
  if (!tariff) return DEFAULT_COMMISSION_RATE;
  return TARIFF_RATES[tariff] ?? DEFAULT_COMMISSION_RATE;
}

export interface ConfectionerTariffSnapshot {
  /** confectioners.id (PK 'conf_*') профиля; null — профиль не найден. */
  confectionerId: string | null;
  /** orders.tariff_snapshot */
  tariff: string | null;
  /** orders.commission_rate_snapshot */
  commissionRate: number | null;
  /** orders.legal_status_snapshot (legalInfo.status) */
  legalStatus: string | null;
}

const NULL_SNAPSHOT: ConfectionerTariffSnapshot = {
  confectionerId: null,
  tariff: null,
  commissionRate: null,
  legalStatus: null,
};

/**
 * Снапшот тарифа кондитера по auth-UUID пользователя (products/orders
 * .confectioner_id). ОДНА выборка .eq("userId", …). Fail-open: профиль не
 * найден или БД недоступна → NULL-снапшот (fallback 0.15 в payout-math),
 * исключение НЕ бросается — доступность заказа важнее снапшота.
 */
export async function resolveConfectionerTariff(
  confectionerUserId: string | null | undefined
): Promise<ConfectionerTariffSnapshot> {
  if (!confectionerUserId) return NULL_SNAPSHOT;

  try {
    const { data, error } = await supabaseAdmin
      .from("confectioners")
      .select("id, tariff, legalInfo")
      // Канон 0034: confectioner_id в products/orders — auth-UUID,
      // у confectioners он в «userId», НЕ в «id» (PK = 'conf_*')
      .eq("userId", confectionerUserId)
      .maybeSingle();

    if (error) {
      console.warn(
        `[confectioner-tariff] lookup by userId=${confectionerUserId} failed: ${error.message}`
      );
      return NULL_SNAPSHOT;
    }
    if (!data) return NULL_SNAPSHOT;

    // Семантика прежнего писателя /api/orders: пустой tariff → 'BASIC' (0.15)
    const tariff = String((data as { tariff?: unknown }).tariff || "BASIC");
    const legalInfo = (data as { legalInfo?: { status?: string } | null }).legalInfo;
    return {
      confectionerId: (data as { id: string }).id ?? null,
      tariff,
      commissionRate: tariffToCommissionRate(tariff),
      legalStatus: legalInfo?.status || null,
    };
  } catch (e) {
    console.warn(
      "[confectioner-tariff] lookup threw (fail-open):",
      e instanceof Error ? e.message : e
    );
    return NULL_SNAPSHOT;
  }
}
