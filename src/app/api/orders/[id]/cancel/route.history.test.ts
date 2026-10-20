/**
 * Gate 20 D1: POST /api/orders/[id]/cancel обязан писать order_status_history
 * правильными колонками (миграция 0006: status_from/status_to — колонки `status`
 * не существует, insert падал и отмена терялась из истории).
 *
 * Контракт после фикса:
 *   1. история: { order_id, status_from: <статус до CAS>, status_to: "CANCELLED",
 *      changed_by, comment } — как в PATCH-роуте (Этап 10 §A2);
 *   2. ошибка записи истории НЕ роняет уже выполненную отмену (статус —
 *      источник истины).
 *
 * Моки: @/lib/supabase/admin (герметичный query-builder), @/lib/auth,
 * @/lib/role-guards, @/lib/n8n, @/lib/yookassa, @/lib/notifications.
 *
 * @vitest-environment node
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// --- Состояние фейковой БД ---

const orderRow = {
  id: "ord-cancel-1",
  number: "UK-2026-000077",
  status: "PENDING",
  user_id: "customer-uuid-1",
  payment_status: "pending",
  total: 3500,
  payout_reserved_at: null,
  payout_request_id: null,
};

const orderUpdates: Array<Record<string, unknown>> = [];
const historyInserts: Array<Record<string, unknown>> = [];
let historyInsertError: { message: string } | null = null;
// имитация конкурентного перехода: CAS-update не находит строк (0 rows)
let casConflict = false;

vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: {
    from: vi.fn((table: string) => {
      if (table === "orders") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: { ...orderRow }, error: null }),
            }),
          }),
          update: (payload: Record<string, unknown>) => {
            orderUpdates.push(payload);
            return {
              eq: () => ({
                eq: () => ({
                  select: () =>
                    Promise.resolve(
                      casConflict
                        ? { data: [], error: null }
                        : { data: [{ id: orderRow.id }], error: null }
                    ),
                }),
              }),
            };
          },
        };
      }
      if (table === "order_status_history") {
        return {
          insert: (payload: Record<string, unknown>) => {
            historyInserts.push(payload);
            return Promise.resolve({ error: historyInsertError });
          },
        };
      }
      // payments читается только при payment_status in (paid|escrow|succeeded)
      throw new Error(`unexpected table ${table}`);
    }),
  },
}));

const getUserFromRequest = vi.fn();
vi.mock("@/lib/auth", () => ({
  getUserFromRequest: (...args: unknown[]) => getUserFromRequest(...args),
}));

const isAdmin = vi.fn();
vi.mock("@/lib/role-guards", () => ({
  isAdmin: (...args: unknown[]) => isAdmin(...args),
}));

vi.mock("@/lib/n8n", () => ({
  emitEvent: vi.fn(() => Promise.resolve({ ok: true })),
}));

vi.mock("@/lib/yookassa", () => ({
  refundPayment: vi.fn(),
}));

vi.mock("@/lib/notifications", () => ({
  sendNotification: vi.fn(() => Promise.resolve({ ok: true })),
}));

import { POST } from "./route";

const CUSTOMER = { id: "customer-uuid-1", userId: "customer-uuid-1", roles: ["CUSTOMER"] };

async function callCancel(reason?: string): Promise<Response> {
  const request = new NextRequest(`http://localhost:3000/api/orders/${orderRow.id}/cancel`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(reason ? { reason } : {}),
  });
  return POST(request, { params: Promise.resolve({ id: orderRow.id }) });
}

beforeEach(() => {
  vi.clearAllMocks();
  orderUpdates.length = 0;
  historyInserts.length = 0;
  historyInsertError = null;
  casConflict = false;
  orderRow.status = "PENDING";
  orderRow.user_id = "customer-uuid-1";
  orderRow.payment_status = "pending";
  orderRow.payout_reserved_at = null;
  orderRow.payout_request_id = null;
  getUserFromRequest.mockResolvedValue(CUSTOMER);
  isAdmin.mockResolvedValue(false);
});

describe("POST /api/orders/[id]/cancel — запись истории статусов (Gate 20 D1)", () => {
  it("отмена пишет историю со status_from/status_to/changed_by/comment (не колонкой status)", async () => {
    const res = await callCancel("Передумал");
    expect(res.status).toBe(200);

    // CAS-обновление заказа прошло
    expect(orderUpdates).toHaveLength(1);
    expect(orderUpdates[0].status).toBe("CANCELLED");

    expect(historyInserts).toHaveLength(1);
    expect(historyInserts[0]).toMatchObject({
      order_id: orderRow.id,
      status_from: "PENDING",
      status_to: "CANCELLED",
      changed_by: CUSTOMER.id,
      comment: "Передумал",
    });
    // колонка `status` не пишется (её нет в схеме 0006)
    expect(historyInserts[0]).not.toHaveProperty("status");
  });

  it("без reason comment = null; status_from берётся из статуса ДО отмены", async () => {
    orderRow.status = "CONFIRMED";
    const res = await callCancel();
    expect(res.status).toBe(200);
    expect(historyInserts[0]).toMatchObject({
      status_from: "CONFIRMED",
      status_to: "CANCELLED",
      comment: null,
    });
  });

  it("ошибка записи истории не роняет выполненную отмену", async () => {
    historyInsertError = { message: "insert failed" };
    const res = await callCancel();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string };
    expect(body.status).toBe("CANCELLED");
  });

  it("CAS-конфликт (0 обновлённых строк) → 409 и история НЕ пишется", async () => {
    casConflict = true;
    const res = await callCancel();
    expect(res.status).toBe(409);
    expect(historyInserts).toHaveLength(0);
  });
});
