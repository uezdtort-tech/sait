/**
 * Интеграционный (in-process HTTP) тест POST /api/checkout — Gate 20 G3.
 *
 * Дефект: витринный путь создания заказа НЕ писал tariff_snapshot /
 * commission_rate_snapshot в order → эскроу-крон и payouts/request считали
 * выплату по DEFAULT_COMMISSION_RATE=0.15 независимо от тарифа (PREMIUM 5%
 * платил 15% — кондитер терял 10 п.п.).
 *
 * Контракт после фикса:
 *   1. checkout делает ОДНУ выборку кондитера по confectioners.userId
 *      (= products.confectioner_id, auth-UUID — канон 0034) и пишет
 *      tariff_snapshot/commission_rate_snapshot/legal_status_snapshot в order;
 *   2. кондитер не найден → checkout НЕ блокируется (доступность витрины),
 *      снапшоты остаются null (fallback 0.15 в payout-math).
 *
 * Моки: @/lib/supabase/admin (герметичный query-builder), @/lib/auth,
 * @/lib/rate-limit, @/lib/ops/acceptance, @/lib/yookassa, @/lib/n8n,
 * @/lib/ops/events, @/lib/notifications — без сети и БД.
 *
 * @vitest-environment node
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// --- Состояние фейковой БД ---
const productRow = {
  id: "prod-1",
  title: "Торт «Медовик»",
  price: 2000,
  status: "published",
  confectioner_id: "11111111-1111-4111-8111-111111111101", // auth-UUID
  fillings: [],
};

let confectionerRow: Record<string, unknown> | null = null;
const orderInserts: Array<Record<string, unknown>> = [];
const orderItemInserts: Array<Record<string, unknown>> = [];
const paymentInserts: Array<Record<string, unknown>> = [];

vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: {
    from: vi.fn((table: string) => {
      // Результат прямого await цепочки select (без терминального single):
      // checkout ждёт select().in("id", …) у products и select-цепочку orders
      // в idempotency pre-check (та — через .maybeSingle()).
      const selectResults: Record<string, unknown> = {
        products: { data: [productRow], error: null },
        orders: { data: null, error: null },
      };
      const chain = {
        select: () => chain,
        eq: () => chain,
        in: () => chain,
        gte: () => chain,
        order: () => chain,
        limit: () => chain,
        then: (resolve: (v: unknown) => void) => {
          resolve(selectResults[table] ?? { data: null, error: null });
        },
        maybeSingle: () => {
          if (table === "confectioners") {
            return Promise.resolve({ data: confectionerRow, error: null });
          }
          // idempotency pre-check (orders) — нет существующего заказа
          return Promise.resolve({ data: null, error: null });
        },
        insert: (payload: unknown) => {
          if (table === "orders") orderInserts.push(payload as Record<string, unknown>);
          if (table === "order_items") orderItemInserts.push(payload as Record<string, unknown>);
          if (table === "payments") paymentInserts.push(payload as Record<string, unknown>);
          return {
            select: () => ({
              single: () =>
                Promise.resolve({
                  data: { id: "order-1", number: "UK-2025-000001" },
                  error: null,
                }),
            }),
          };
        },
      };
      return chain;
    }),
  },
}));

vi.mock("@/lib/auth", () => ({
  getUserFromRequest: vi.fn(() =>
    Promise.resolve({
      id: "customer-uuid-1",
      userId: "customer-uuid-1",
      roles: ["CUSTOMER"],
      email: "customer@test.local",
    })
  ),
}));

vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn(() => Promise.resolve(null)),
  getClientIP: vi.fn(() => "127.0.0.1"),
  RATE_LIMITS: { payment: { limit: 5, windowMs: 60_000 } },
}));

vi.mock("@/lib/ops/acceptance", () => ({
  checkAcceptance: vi.fn(() =>
    Promise.resolve({
      canAccept: true,
      availability: [],
      reasons: [],
      suggestions: [],
      alternativeWindows: [],
    })
  ),
  loadProductItemsData: vi.fn(() => Promise.resolve([])),
}));

vi.mock("@/lib/yookassa", () => ({
  isYookassaConfigured: vi.fn(() => false),
  createPayment: vi.fn(),
}));

vi.mock("@/lib/n8n", () => ({
  emitEvent: vi.fn(() => Promise.resolve({ ok: true })),
}));

vi.mock("@/lib/ops/events", () => ({
  recordEvent: vi.fn(() => Promise.resolve()),
}));

vi.mock("@/lib/notifications", () => ({
  sendNotification: vi.fn(() => Promise.resolve({ ok: true })),
}));

import { POST } from "./route";

function makeCheckoutRequest(): NextRequest {
  return new NextRequest("http://localhost:3000/api/checkout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      cartItems: [{ product_id: "prod-1", quantity: 1 }],
      deliveryType: "pickup",
      deliveryCity: "Москва",
      customerName: "Тест Тестов",
      customerPhone: "+79991234567",
      paymentMethod: "card",
    }),
  });
}

describe("POST /api/checkout: снапшот тарифа/комиссии в заказе (G3)", () => {
  beforeEach(() => {
    orderInserts.length = 0;
    orderItemInserts.length = 0;
    paymentInserts.length = 0;
    confectionerRow = null;
  });

  it("кондитер PREMIUM найден по userId → заказ содержит tariff_snapshot=PREMIUM и commission_rate_snapshot=0.05", async () => {
    confectionerRow = { tariff: "PREMIUM", legalInfo: { status: "NPD" } };

    const res = await POST(makeCheckoutRequest());
    expect(res.status).toBe(200);

    expect(orderInserts).toHaveLength(1);
    const order = orderInserts[0];
    expect(order.confectioner_id).toBe(productRow.confectioner_id);
    expect(order.tariff_snapshot).toBe("PREMIUM");
    expect(order.commission_rate_snapshot).toBe(0.05);
    expect(order.legal_status_snapshot).toBe("NPD");
    // заказ и позиции реально созданы
    expect(orderItemInserts).toHaveLength(1);
    expect(paymentInserts).toHaveLength(1);
  });

  it("кондитер START → commission_rate_snapshot 0.15", async () => {
    confectionerRow = { tariff: "START", legalInfo: null };
    const res = await POST(makeCheckoutRequest());
    expect(res.status).toBe(200);
    expect(orderInserts[0].tariff_snapshot).toBe("START");
    expect(orderInserts[0].commission_rate_snapshot).toBe(0.15);
  });

  it("кондитер не найден → checkout НЕ блокируется, снапшоты null (fallback 0.15 в payout-math)", async () => {
    confectionerRow = null;
    const res = await POST(makeCheckoutRequest());
    expect(res.status).toBe(200);

    const order = orderInserts[0];
    expect(order.confectioner_id).toBe(productRow.confectioner_id);
    expect(order.tariff_snapshot).toBeNull();
    expect(order.commission_rate_snapshot).toBeNull();
    expect(order.legal_status_snapshot).toBeNull();

    const body = await res.json();
    expect(body.orderId).toBe("order-1");
  });

  it("custom-позиция без товара → confectioner_id/sнапшоты null, заказ создаётся", async () => {
    confectionerRow = { tariff: "PREMIUM", legalInfo: null };
    const req = new NextRequest("http://localhost:3000/api/checkout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        cartItems: [
          {
            custom: { productType: "cake", servings: 8 },
            quantity: 1,
          },
        ],
        deliveryType: "pickup",
        deliveryCity: "Москва",
        customerName: "Тест Тестов",
        customerPhone: "+79991234567",
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(orderInserts[0].confectioner_id).toBeNull();
    expect(orderInserts[0].commission_rate_snapshot).toBeNull();
  });
});
