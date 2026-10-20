/**
 * Gate 20 B5: PATCH /api/services/bookings/[id] — переходы статуса брони.
 *
 * Прежде существовали только GET/POST — брони навсегда зависали в pending
 * (переходы не реализовывал никто). Контракт:
 *   • ownership: provider_id (владелец услуги) или user_id (клиент брони);
 *   • статус-машина из миграции 0040:91 (pending|confirmed|rejected|cancelled|
 *     completed):
 *       provider: pending→confirmed|rejected, confirmed→completed|cancelled;
 *       customer: pending→cancelled, confirmed→cancelled;
 *   • CAS: update … .eq("status", текущий) → 0 строк → 409;
 *   • невалидный переход → 400, чужая бронь → 403, нет брони → 404.
 *
 * @vitest-environment node
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const bookingRow = {
  id: "bk-1",
  service_product_id: "sp-1",
  user_id: "customer-uuid-1",
  provider_id: "provider-uuid-1",
  status: "pending",
};

const state = {
  booking: bookingRow as Record<string, unknown> | null,
  updates: [] as Array<Record<string, unknown>>,
  casConflict: false,
};

vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: {
    from: vi.fn((table: string) => {
      if (table !== "service_bookings") throw new Error(`unexpected table ${table}`);
      const b: Record<string, unknown> = {
        select: () => ({
          eq: () => ({
            maybeSingle: () => Promise.resolve({ data: state.booking, error: null }),
          }),
        }),
        update: (payload: Record<string, unknown>) => {
          state.updates.push(payload);
          const builder = {
            eq: () => builder,
            select: () =>
              Promise.resolve(
                state.casConflict
                  ? { data: [], error: null }
                  : { data: [{ ...bookingRow, ...payload }], error: null }
              ),
          };
          return builder;
        },
      };
      return b;
    }),
  },
}));

const getUserFromRequest = vi.fn();
vi.mock("@/lib/auth", () => ({
  getUserFromRequest: (...args: unknown[]) => getUserFromRequest(...args),
}));

vi.mock("@/lib/n8n", () => ({
  emitEvent: vi.fn(() => Promise.resolve({ ok: true })),
}));

import { PATCH } from "./route";

const PROVIDER = { id: "provider-uuid-1", userId: "provider-uuid-1", roles: ["ANIMATOR"] };
const CUSTOMER = { id: "customer-uuid-1", userId: "customer-uuid-1", roles: ["CUSTOMER"] };
const STRANGER = { id: "stranger-uuid", userId: "stranger-uuid", roles: ["CUSTOMER"] };

function makeRequest(body: Record<string, unknown>): NextRequest {
  return new NextRequest("http://localhost:3000/api/services/bookings/bk-1", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  state.updates.length = 0;
  state.casConflict = false;
  state.booking = { ...bookingRow };
});

describe("PATCH /api/services/bookings/[id] (Gate 20 B5)", () => {
  it("провайдер подтверждает pending → confirmed (CAS по текущему статусу)", async () => {
    getUserFromRequest.mockResolvedValue(PROVIDER);
    const res = await PATCH(makeRequest({ status: "confirmed", comment: "Ждём вас!" }), {
      params: Promise.resolve({ id: "bk-1" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { booking: { status: string } };
    expect(body.booking.status).toBe("confirmed");
    expect(state.updates[0]).toMatchObject({ status: "confirmed", comment: "Ждём вас!" });
  });

  it("клиент отменяет свою pending-бронь → cancelled", async () => {
    getUserFromRequest.mockResolvedValue(CUSTOMER);
    const res = await PATCH(makeRequest({ status: "cancelled" }), {
      params: Promise.resolve({ id: "bk-1" }),
    });
    expect(res.status).toBe(200);
    expect(state.updates[0].status).toBe("cancelled");
  });

  it("провайдер завершает confirmed → completed", async () => {
    getUserFromRequest.mockResolvedValue(PROVIDER);
    state.booking = { ...bookingRow, status: "confirmed" };
    const res = await PATCH(makeRequest({ status: "completed" }), {
      params: Promise.resolve({ id: "bk-1" }),
    });
    expect(res.status).toBe(200);
    expect(state.updates[0].status).toBe("completed");
  });

  it("клиент не может confirm/reject/completed — только отменить (400)", async () => {
    getUserFromRequest.mockResolvedValue(CUSTOMER);
    for (const target of ["confirmed", "rejected", "completed"]) {
      const res = await PATCH(makeRequest({ status: target }), {
        params: Promise.resolve({ id: "bk-1" }),
      });
      expect(res.status).toBe(400);
    }
    expect(state.updates).toHaveLength(0);
  });

  it("невалидный переход (pending → completed сразу) → 400", async () => {
    getUserFromRequest.mockResolvedValue(PROVIDER);
    const res = await PATCH(makeRequest({ status: "completed" }), {
      params: Promise.resolve({ id: "bk-1" }),
    });
    expect(res.status).toBe(400);
    expect(state.updates).toHaveLength(0);
  });

  it("чужая бронь → 403", async () => {
    getUserFromRequest.mockResolvedValue(STRANGER);
    const res = await PATCH(makeRequest({ status: "confirmed" }), {
      params: Promise.resolve({ id: "bk-1" }),
    });
    expect(res.status).toBe(403);
    expect(state.updates).toHaveLength(0);
  });

  it("несуществующая бронь → 404; неизвестный статус → 400", async () => {
    getUserFromRequest.mockResolvedValue(PROVIDER);
    state.booking = null;
    const notFound = await PATCH(makeRequest({ status: "confirmed" }), {
      params: Promise.resolve({ id: "bk-x" }),
    });
    expect(notFound.status).toBe(404);

    state.booking = { ...bookingRow };
    const bad = await PATCH(makeRequest({ status: "exploded" }), {
      params: Promise.resolve({ id: "bk-1" }),
    });
    expect(bad.status).toBe(400);
  });

  it("CAS-конфликт (0 обновлённых строк) → 409", async () => {
    getUserFromRequest.mockResolvedValue(PROVIDER);
    state.casConflict = true;
    const res = await PATCH(makeRequest({ status: "confirmed" }), {
      params: Promise.resolve({ id: "bk-1" }),
    });
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/изменился|повтор/i);
  });

  it("без авторизации → 401", async () => {
    getUserFromRequest.mockResolvedValue(null);
    const res = await PATCH(makeRequest({ status: "confirmed" }), {
      params: Promise.resolve({ id: "bk-1" }),
    });
    expect(res.status).toBe(401);
  });
});
