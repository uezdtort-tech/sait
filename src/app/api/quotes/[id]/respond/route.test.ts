/**
 * Gate 20 B3: POST /api/quotes/[id]/respond — ответ кондитера на заявку.
 *
 * Контракт после фикса:
 *   • body.action = "quote" (default) | "decline";
 *   • quote → confectioner_quotes (status pending) + quote_requests.status
 *     = "quoted" (только из pending/sent) + уведомление покупателю;
 *   • decline → confectioner_quotes (status rejected, нулевые суммы) +
 *     уведомление покупателю (статус заявки не трогаем — остальные
 *     кондитеры ещё могут ответить);
 *   • числа в копейках: целые ≥ 0, скидка 0..100 → иначе 422;
 *   • уведомление fail-safe: ошибка — server-side лог, ответ не роняется.
 *
 * @vitest-environment node
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// --- Состояние фейковой БД ---

const state = {
  confectionerRow: { id: "conf_1" } as Record<string, unknown> | null,
  quoteRequestRow: {
    id: "qr-1",
    confectioner_ids: ["conf_1"],
    city: "Тула",
    customer_id: "customer-uuid-1",
  } as Record<string, unknown> | null,
  pricingRow: null as Record<string, unknown> | null,
  existingQuoteRow: null as Record<string, unknown> | null,
  quoteInserts: [] as Array<Record<string, unknown>>,
  quoteUpdates: [] as Array<Record<string, unknown>>,
  requestUpdates: [] as Array<Record<string, unknown>>,
  notificationInserts: [] as Array<Record<string, unknown>>,
  notificationError: null as { message: string } | null,
};

vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: {
    from: vi.fn((table: string) => {
      const b: Record<string, unknown> = {
        select: () => b,
        eq: () => b,
        in: () => b,
        update: (payload: Record<string, unknown>) => {
          if (table === "quote_requests") state.requestUpdates.push(payload);
          if (table === "confectioner_quotes") state.quoteUpdates.push(payload);
          // универсальный post-update билдер: .eq().select().single() |
          // .eq().in() (thenable) | .eq().in().select()
          const postUpdate: Record<string, unknown> = {
            eq: () => postUpdate,
            in: () => postUpdate,
            select: () => postUpdate,
            single: () =>
              Promise.resolve({ data: { id: "cq-1", ...payload }, error: null }),
            then: (resolve: (v: unknown) => void) =>
              resolve({ data: [{ id: "qr-1" }], error: null }),
          };
          return postUpdate;
        },
      };
      if (table === "confectioners" || table === "quote_requests" || table === "confectioner_pricing" || table === "confectioner_quotes") {
        b.maybeSingle = () => {
          if (table === "confectioners") return Promise.resolve({ data: state.confectionerRow, error: null });
          if (table === "quote_requests") return Promise.resolve({ data: state.quoteRequestRow, error: null });
          if (table === "confectioner_pricing") return Promise.resolve({ data: state.pricingRow, error: null });
          return Promise.resolve({ data: state.existingQuoteRow, error: null });
        };
      }
      if (table === "confectioner_quotes") {
        b.insert = (payload: Record<string, unknown>) => {
          state.quoteInserts.push(payload);
          return {
            select: () => ({
              single: () => Promise.resolve({ data: { id: "cq-new", ...payload }, error: null }),
            }),
          };
        };
      }
      if (table === "quote_requests") {
        b.then = (resolve: (v: unknown) => void) => resolve({ data: [{ id: "qr-1" }], error: null });
      }
      if (table === "notifications") {
        b.insert = (payload: Record<string, unknown>) => {
          state.notificationInserts.push(payload);
          if (state.notificationError) return Promise.reject(new Error(state.notificationError.message));
          return Promise.resolve({ error: null });
        };
      }
      return b;
    }),
  },
}));

const getUserFromRequest = vi.fn();
vi.mock("@/lib/auth", () => ({
  getUserFromRequest: (...args: unknown[]) => getUserFromRequest(...args),
}));

const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

import { POST } from "./route";

const CONFECTIONER = { id: "user-conf-1", userId: "user-conf-1", roles: ["CONFECTIONER"] };

function makeRequest(body: Record<string, unknown>): NextRequest {
  return new NextRequest("http://localhost:3000/api/quotes/qr-1/respond", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  state.confectionerRow = { id: "conf_1" };
  state.quoteRequestRow = {
    id: "qr-1",
    confectioner_ids: ["conf_1"],
    city: "Тула",
    customer_id: "customer-uuid-1",
  };
  state.pricingRow = null;
  state.existingQuoteRow = null;
  state.quoteInserts.length = 0;
  state.quoteUpdates.length = 0;
  state.requestUpdates.length = 0;
  state.notificationInserts.length = 0;
  state.notificationError = null;
  getUserFromRequest.mockResolvedValue(CONFECTIONER);
});

describe("POST /api/quotes/[id]/respond — действие quote (Gate 20 B3)", () => {
  it("создаёт предложение (status pending) и переводит заявку в quoted", async () => {
    const res = await POST(makeRequest({ base_cost: 350000, comment: "Готова!", prep_days: 2 }), {
      params: Promise.resolve({ id: "qr-1" }),
    });
    expect(res.status).toBe(200);

    expect(state.quoteInserts).toHaveLength(1);
    expect(state.quoteInserts[0]).toMatchObject({
      quote_request_id: "qr-1",
      confectioner_id: "conf_1",
      base_cost: 350000,
      subtotal: 350000,
      total_price: 350000,
      status: "pending",
    });
    expect(state.requestUpdates).toHaveLength(1);
    expect(state.requestUpdates[0].status).toBe("quoted");
  });

  it("уведомляет покупателя с корректным user_id и metadata", async () => {
    const res = await POST(makeRequest({ base_cost: 350000 }), {
      params: Promise.resolve({ id: "qr-1" }),
    });
    expect(res.status).toBe(200);
    expect(state.notificationInserts).toHaveLength(1);
    expect(state.notificationInserts[0]).toMatchObject({
      user_id: "customer-uuid-1",
      type: "quote_response",
    });
    expect(state.notificationInserts[0].metadata).toMatchObject({
      quote_request_id: "qr-1",
      confectioner_id: "conf_1",
      action: "quote",
    });
  });

  it("ошибка уведомления не роняет ответ (fail-safe + server-side лог)", async () => {
    state.notificationError = { message: "notifications down" };
    const res = await POST(makeRequest({ base_cost: 350000 }), {
      params: Promise.resolve({ id: "qr-1" }),
    });
    expect(res.status).toBe(200);
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it("отрицательная/дробная цена → 422, ничего не создаётся", async () => {
    const negative = await POST(makeRequest({ base_cost: -5 }), {
      params: Promise.resolve({ id: "qr-1" }),
    });
    expect(negative.status).toBe(422);

    const fractional = await POST(makeRequest({ base_cost: 10.5 }), {
      params: Promise.resolve({ id: "qr-1" }),
    });
    expect(fractional.status).toBe(422);

    const badDiscount = await POST(makeRequest({ base_cost: 100, discount_percent: 150 }), {
      params: Promise.resolve({ id: "qr-1" }),
    });
    expect(badDiscount.status).toBe(422);

    expect(state.quoteInserts).toHaveLength(0);
    expect(state.requestUpdates).toHaveLength(0);
  });

  it("запрос не этому кондитеру → 403", async () => {
    state.quoteRequestRow = { id: "qr-1", confectioner_ids: ["conf_2"], city: "Тула", customer_id: "c1" };
    const res = await POST(makeRequest({ base_cost: 100 }), {
      params: Promise.resolve({ id: "qr-1" }),
    });
    expect(res.status).toBe(403);
    expect(state.quoteInserts).toHaveLength(0);
  });

  it("повторный ответ обновляет существующее предложение (upsert)", async () => {
    state.existingQuoteRow = { id: "cq-1" };
    const res = await POST(makeRequest({ base_cost: 400000 }), {
      params: Promise.resolve({ id: "qr-1" }),
    });
    expect(res.status).toBe(200);
    expect(state.quoteInserts).toHaveLength(0);
    expect(state.quoteUpdates).toHaveLength(1);
    expect(state.quoteUpdates[0].total_price).toBe(400000);
  });
});

describe("POST /api/quotes/[id]/respond — действие decline (Gate 20 B3)", () => {
  it("пишет confectioner_quotes со статусом rejected (нулевые суммы), статус заявки не трогает", async () => {
    const res = await POST(
      makeRequest({ action: "decline", comment: "Не успеваю к дате" }),
      { params: Promise.resolve({ id: "qr-1" }) }
    );
    expect(res.status).toBe(200);

    expect(state.quoteInserts).toHaveLength(1);
    expect(state.quoteInserts[0]).toMatchObject({
      quote_request_id: "qr-1",
      confectioner_id: "conf_1",
      status: "rejected",
      total_price: 0,
      comment: "Не успеваю к дате",
    });
    expect(state.requestUpdates).toHaveLength(0);
  });

  it("уведомляет покупателя об отказе (action: decline)", async () => {
    const res = await POST(makeRequest({ action: "decline" }), {
      params: Promise.resolve({ id: "qr-1" }),
    });
    expect(res.status).toBe(200);
    expect(state.notificationInserts[0].metadata).toMatchObject({ action: "decline" });
    expect(state.notificationInserts[0].title).toBeTruthy();
  });
});
