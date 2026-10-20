/**
 * Unit-тесты resolveConfectionerTariff — единая логика снапшота
 * тарифа/комиссии кондитера для заказов (Gate 20, G3).
 *
 * Канон идентичности (0034_money_path_identity.sql):
 *   • products.confectioner_id / orders.confectioner_id — auth-UUID пользователя;
 *   • confectioners.id — TEXT 'conf_*' (PK бизнес-профиля);
 *   • связь профиля с пользователем — confectioners.userId.
 *   ⇒ профиль кондитера ищется ТОЛЬКО по .eq("userId", <auth-uuid>)
 *     (образец: src/app/api/products/route.ts:234-239).
 *
 * Ставки тарифов = серверная карта снапшотов (прежний источник:
 * src/app/api/orders/route.ts TARIFF_RATES), fallback — DEFAULT_COMMISSION_RATE
 * из payout-math (0.15). Формулы выплаты не меняются.
 *
 * @vitest-environment node
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// Строка кондитера, которую вернёт мок по последнему .eq("userId", ...)
let confectionerRow: Record<string, unknown> | null = null;
let lastConfectionerFilter: { column: string; value: unknown } | null = null;
let confectionerError: unknown = null;

vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: {
    from: vi.fn((table: string) => {
      if (table !== "confectioners") {
        throw new Error(`unexpected table in test: ${table}`);
      }
      const builder = {
        select: () => builder,
        eq: (column: string, value: unknown) => {
          lastConfectionerFilter = { column, value };
          return builder;
        },
        maybeSingle: () =>
          Promise.resolve({ data: confectionerRow ? { ...confectionerRow } : null, error: confectionerError }),
      };
      return builder;
    }),
  },
}));

import {
  TARIFF_RATES,
  resolveConfectionerTariff,
  tariffToCommissionRate,
  type ConfectionerTariffSnapshot,
} from "@/lib/confectioner-tariff";
import { DEFAULT_COMMISSION_RATE } from "@/lib/payout-math";

describe("confectioner-tariff: карта тариф → ставка комиссии", () => {
  it("START 15%, PROFI 10%, PREMIUM 5%, BASIC 15%, BUSINESS 8%", () => {
    expect(tariffToCommissionRate("START")).toBe(0.15);
    expect(tariffToCommissionRate("PROFI")).toBe(0.1);
    expect(tariffToCommissionRate("PREMIUM")).toBe(0.05);
    expect(tariffToCommissionRate("BASIC")).toBe(0.15);
    expect(tariffToCommissionRate("BUSINESS")).toBe(0.08);
  });

  it("TARIFF_RATES покрывает все тарифы enum'а БД (0001) + PROFI (0017 Prisma)", () => {
    // tariff enum (0001): START | BASIC | PREMIUM | BUSINESS; PROFI — Tariff из 0017
    for (const t of ["START", "BASIC", "PREMIUM", "BUSINESS", "PROFI"]) {
      expect(TARIFF_RATES[t]).toBeTypeOf("number");
    }
  });

  it("неизвестный тариф → DEFAULT_COMMISSION_RATE (0.15), не undefined", () => {
    expect(tariffToCommissionRate("GOLD")).toBe(DEFAULT_COMMISSION_RATE);
    expect(tariffToCommissionRate("")).toBe(DEFAULT_COMMISSION_RATE);
    expect(DEFAULT_COMMISSION_RATE).toBe(0.15);
  });
});

describe("confectioner-tariff: resolveConfectionerTariff", () => {
  beforeEach(() => {
    confectionerRow = null;
    confectionerError = null;
    lastConfectionerFilter = null;
  });

  it("ищет профиль ТОЛЬКО по userId (auth-UUID), а не по id", async () => {
    confectionerRow = { tariff: "PREMIUM", legalInfo: { status: "NPD" } };
    await resolveConfectionerTariff("11111111-1111-4111-8111-111111111101");
    expect(lastConfectionerFilter).toEqual({
      column: "userId",
      value: "11111111-1111-4111-8111-111111111101",
    });
  });

  it("PREMIUM → tariff_snapshot PREMIUM, ставка 0.05, legal_status из legalInfo.status", async () => {
    confectionerRow = { tariff: "PREMIUM", legalInfo: { status: "NPD" } };
    const snap: ConfectionerTariffSnapshot = await resolveConfectionerTariff("user-uuid-1");
    expect(snap.tariff).toBe("PREMIUM");
    expect(snap.commissionRate).toBe(0.05);
    expect(snap.legalStatus).toBe("NPD");
  });

  it("пустой tariff в строке → 'BASIC' (семантика прежнего писателя /api/orders)", async () => {
    confectionerRow = { tariff: "", legalInfo: null };
    const snap = await resolveConfectionerTariff("user-uuid-2");
    expect(snap.tariff).toBe("BASIC");
    expect(snap.commissionRate).toBe(0.15);
    expect(snap.legalStatus).toBeNull();
  });

  it("кондитер не найден (NULL-снапшоты, доступность не блокируется)", async () => {
    confectionerRow = null;
    const snap = await resolveConfectionerTariff("user-uuid-missing");
    expect(snap).toEqual({ confectionerId: null, tariff: null, commissionRate: null, legalStatus: null });
  });

  it("ошибка БД → NULL-снапшоты (fail-open), не бросает", async () => {
    confectionerError = { message: "connection refused" };
    const snap = await resolveConfectionerTariff("user-uuid-3");
    expect(snap.tariff).toBeNull();
    expect(snap.commissionRate).toBeNull();
    expect(snap.legalStatus).toBeNull();
  });

  it("null/пустой вход → NULL-снапшоты без запроса к БД", async () => {
    const snap = await resolveConfectionerTariff(null);
    expect(snap.tariff).toBeNull();
    expect(lastConfectionerFilter).toBeNull(); // запрос не выполнялся
  });
});
