/**
 * Gate 20 B1/B2/B4: конвейер запроса цен (quote_requests → confectioner_quotes).
 *
 * B1 (fix): уведомления о новом запросе всегда падали — insert notifications
 * с user_id: null при NOT NULL (0010), колонка `data` вместо `metadata`,
 * forEach без await и проглоченные ошибки. Контракт после фикса:
 *   • получатели резолвятся через confectioners (confectioner_ids → userId);
 *   • корректные колонки (user_id, metadata);
 *   • await + Promise.allSettled, ошибка — server-side лог, ответ не роняется.
 *
 * B4 (fix): валидация тела POST — кондитеры существуют, estimated_price —
 * целое неотрицательное число копеек, текстовые поля ограничены → 422.
 *
 * B2 (fix): GET ?mode=confectioner без !inner — новые запросы (без ответов)
 * видны; свои ответы — вторым запросом (чужие не утекают).
 *
 * @vitest-environment node
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

// --- Состояние фейковой БД ---

const quoteRequestRow = {
  id: "qr-1",
  customer_id: "customer-uuid-1",
  customer_name: "Ольга Иванова",
  product_type: "cake",
  city: "Тула",
  delivery_date: "2026-12-01",
  estimated_price: 350000, // копейки
  confectioner_ids: ["conf_1", "conf_2"],
  status: "sent",
  created_at: "2026-05-01T10:00:00Z",
};

const state = {
  quoteInserts: [] as Array<Record<string, unknown>>,
  quoteInsertResult: { data: { ...quoteRequestRow }, error: null } as { data: unknown; error: unknown },
  confectionersInResult: { data: [], error: null } as { data: unknown; error: unknown },
  confectionerMaybeResult: { data: null, error: null } as { data: unknown; error: unknown },
  quoteRequestsListResult: { data: [] as Array<Record<string, unknown>>, error: null as unknown },
  ownQuotesListResult: { data: [] as Array<Record<string, unknown>>, error: null as unknown },
  notificationInserts: [] as Array<Record<string, unknown>>,
  notificationError: null as { message: string } | null,
  notificationReject: false,
};

vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: {
    from: vi.fn((table: string) => {
      const b: Record<string, unknown> = {
        select: () => b,
        eq: () => b,
        contains: () => b,
        in: () => b,
        order: () => b,
        limit: () => b,
      };
      if (table === "quote_requests") {
        b.insert = (payload: Record<string, unknown>) => {
          state.quoteInserts.push(payload);
          const insertResult = state.quoteInsertResult;
          return {
            select: () => ({
              single: () => Promise.resolve(insertResult),
            }),
          };
        };
        b.then = (resolve: (v: unknown) => void) => resolve(state.quoteRequestsListResult);
      } else if (table === "confectioners") {
        b.maybeSingle = () => Promise.resolve(state.confectionerMaybeResult);
        b.then = (resolve: (v: unknown) => void) => resolve(state.confectionersInResult);
      } else if (table === "confectioner_quotes") {
        b.then = (resolve: (v: unknown) => void) => resolve(state.ownQuotesListResult);
      } else if (table === "notifications") {
        b.insert = (payload: Record<string, unknown>) => {
          state.notificationInserts.push(payload);
          if (state.notificationReject) {
            return Promise.reject(new Error("notifications unavailable"));
          }
          return Promise.resolve({ error: state.notificationError });
        };
      } else {
        throw new Error(`unexpected table ${table}`);
      }
      return b;
    }),
  },
}));

const getUserFromRequest = vi.fn();
vi.mock("@/lib/auth", () => ({
  getUserFromRequest: (...args: unknown[]) => getUserFromRequest(...args),
}));

import { POST } from "./route";

const CUSTOMER = {
  id: "customer-uuid-1",
  userId: "customer-uuid-1",
  roles: ["CUSTOMER"],
  name: "Ольга Иванова",
};

function makePostRequest(body: Record<string, unknown>): NextRequest {
  return new NextRequest("http://localhost:3000/api/quotes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function validBody(): Record<string, unknown> {
  return {
    product_type: "cake",
    product_type_label: "Торт",
    city: "Тула",
    delivery_date: "2026-12-01",
    comment: "Хочу торт с машинкой",
    inscription: "С днём рождения",
    estimated_price: 350000, // копейки
    estimated_delivery_cost: 50000,
    confectioner_ids: ["conf_1", "conf_2"],
  };
}

const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

beforeEach(() => {
  vi.clearAllMocks();
  state.quoteInserts.length = 0;
  state.notificationInserts.length = 0;
  state.quoteInsertResult = { data: { ...quoteRequestRow }, error: null };
  state.confectionersInResult = {
    data: [
      { id: "conf_1", userId: "user-conf-1" },
      { id: "conf_2", userId: "user-conf-2" },
    ],
    error: null,
  };
  state.confectionerMaybeResult = { data: null, error: null };
  state.quoteRequestsListResult = { data: [], error: null };
  state.ownQuotesListResult = { data: [], error: null };
  state.notificationError = null;
  state.notificationReject = false;
  getUserFromRequest.mockResolvedValue(CUSTOMER);
});

afterEach(() => {
  consoleErrorSpy.mockClear();
});

describe("POST /api/quotes — уведомления кондитерам (Gate 20 B1)", () => {
  it("каждому выбранному кондитеру уходит уведомление с user_id=userId и metadata (не data)", async () => {
    const res = await POST(makePostRequest(validBody()));
    expect(res.status).toBe(201);

    expect(state.notificationInserts).toHaveLength(2);
    const byConf = Object.fromEntries(
      state.notificationInserts.map((n) => [n.metadata && (n.metadata as { confectioner_id: string }).confectioner_id, n])
    );
    expect(byConf.conf_1).toMatchObject({
      user_id: "user-conf-1",
      type: "new_quote_request",
    });
    expect(byConf.conf_2).toMatchObject({
      user_id: "user-conf-2",
      type: "new_quote_request",
    });
    // корректные колонки схемы 0010
    for (const n of state.notificationInserts) {
      expect(typeof n.user_id).toBe("string");
      expect(n.user_id).not.toBeNull();
      expect(n.metadata).toMatchObject({ quote_request_id: "qr-1" });
      expect(n).not.toHaveProperty("data");
      expect(n.title).toBeTruthy();
      expect(n.body).toBeTruthy();
    }
  });

  it("кондитер с пустым userId НЕ получает insert с user_id: null (defensive-фильтр)", async () => {
    // B4 проверяет существование профиля (оба известны), но защита B1
    // остаётся: строка без userId не превращается в insert с null.
    state.confectionersInResult = {
      data: [
        { id: "conf_1", userId: "user-conf-1" },
        { id: "conf_2", userId: "" },
      ],
      error: null,
    };

    const res = await POST(makePostRequest(validBody()));
    expect(res.status).toBe(201);
    expect(state.notificationInserts).toHaveLength(1);
    expect(state.notificationInserts[0].user_id).toBe("user-conf-1");
  });

  it("ошибка вставки уведомления не роняет ответ (201), но фиксируется в server-side логе", async () => {
    state.notificationError = { message: "duplicate key" };

    const res = await POST(makePostRequest(validBody()));
    expect(res.status).toBe(201);
    const body = (await res.json()) as { quoteRequest: { id: string } };
    expect(body.quoteRequest.id).toBe("qr-1");
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it("rejected-промис уведомления не роняет ответ (201), логируется", async () => {
    state.notificationReject = true;

    const res = await POST(makePostRequest(validBody()));
    expect(res.status).toBe(201);
    expect(consoleErrorSpy).toHaveBeenCalled();
  });
});

describe("POST /api/quotes — валидация тела (Gate 20 B4)", () => {
  it("estimated_price отрицательный → 422, запрос не создаётся", async () => {
    const res = await POST(makePostRequest({ ...validBody(), estimated_price: -5 }));
    expect(res.status).toBe(422);
    expect(state.quoteInserts).toHaveLength(0);
    expect(state.notificationInserts).toHaveLength(0);
  });

  it("estimated_price дробный / нечисловой → 422 (копейки — целые)", async () => {
    const fractional = await POST(makePostRequest({ ...validBody(), estimated_price: 1500.5 }));
    expect(fractional.status).toBe(422);

    const notNumber = await POST(makePostRequest({ ...validBody(), estimated_price: "много" }));
    expect(notNumber.status).toBe(422);

    const badDelivery = await POST(
      makePostRequest({ ...validBody(), estimated_delivery_cost: -1 })
    );
    expect(badDelivery.status).toBe(422);
    expect(state.quoteInserts).toHaveLength(0);
  });

  it("неизвестный confectioner_id → 422, уведомления не шлются", async () => {
    state.confectionersInResult = { data: [{ id: "conf_1", userId: "user-conf-1" }], error: null };

    const res = await POST(makePostRequest(validBody()));
    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/кондитер/i);
    expect(state.quoteInserts).toHaveLength(0);
    expect(state.notificationInserts).toHaveLength(0);
  });

  it("текстовые поля сверх лимита → 422", async () => {
    const longComment = await POST(
      makePostRequest({ ...validBody(), comment: "ж".repeat(2001) })
    );
    expect(longComment.status).toBe(422);

    const longInscription = await POST(
      makePostRequest({ ...validBody(), inscription: "и".repeat(101) })
    );
    expect(longInscription.status).toBe(422);

    const longCity = await POST(makePostRequest({ ...validBody(), city: "г".repeat(201) }));
    expect(longCity.status).toBe(422);

    const longAddress = await POST(
      makePostRequest({ ...validBody(), address: "а".repeat(501) })
    );
    expect(longAddress.status).toBe(422);

    expect(state.quoteInserts).toHaveLength(0);
  });

  it("discount_percent вне 0..100 → 422", async () => {
    const res = await POST(makePostRequest({ ...validBody(), discount_percent: 120 }));
    expect(res.status).toBe(422);
    expect(state.quoteInserts).toHaveLength(0);
  });

  it("валидное тело → 201 и запрос создаётся (валидация не ломает golden path)", async () => {
    const res = await POST(makePostRequest(validBody()));
    expect(res.status).toBe(201);
    expect(state.quoteInserts).toHaveLength(1);
    expect(state.quoteInserts[0]).toMatchObject({
      city: "Тула",
      estimated_price: 350000,
      confectioner_ids: ["conf_1", "conf_2"],
    });
  });
});
