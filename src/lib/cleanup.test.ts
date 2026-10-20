/**
 * Unit-тесты cleanupAbandonedCarts — защита корзин активных пользователей
 * (Gate 20, G9.9).
 *
 * Канон (0002_marketplace.sql, src/app/api/checkout/route.ts, src/app/api/orders/route.ts):
 *   orders пишется с user_id; колонки customer_id в orders НЕТ.
 *   Фильтр «недавние заказы» обязан идти по orders.user_id — фильтр по
 *   customer_id валил защиту (query падал, корзины активных удалялись).
 *
 * @vitest-environment node
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

type TableResult = { data: unknown; error: unknown; count?: number };

// Очереди результатов по таблицам: from(table) забирает следующий элемент.
let cartResults: TableResult[] = [];
let orderResults: TableResult[] = [];
// Журнал filter-вызовов: { table, op, col, val }.
let filterCalls: Array<{ table: string; op: string; col?: string; val?: unknown }> = [];

vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: {
    from: vi.fn((table: string) => {
      const queue = table === "orders" ? orderResults : cartResults;
      const result: TableResult = queue.shift() ?? { data: [], error: null };
      const b: Record<string, unknown> = {};
      for (const op of ["select", "lt", "eq", "in", "gte", "delete", "not"]) {
        b[op] = (col?: string, val?: unknown) => {
          filterCalls.push({ table, op, col, val });
          return b;
        };
      }
      // thenable — supabase-js builder awaited напрямую
      b.then = (resolve?: (v: TableResult) => unknown, reject?: (e: unknown) => unknown) =>
        Promise.resolve(result).then(resolve, reject);
      return b;
    }),
  },
}));

import { cleanupAbandonedCarts } from "@/lib/cleanup";

function resetQueues() {
  cartResults = [];
  orderResults = [];
  filterCalls = [];
}

describe("cleanupAbandonedCarts (G9.9)", () => {
  beforeEach(resetQueues);

  it("защита корзины активного: фильтр недавних заказов идёт по orders.user_id, корзина такого пользователя НЕ удаляется", async () => {
    cartResults = [
      { data: [{ id: "c1", user_id: "u1" }, { id: "c2", user_id: "u2" }], error: null },
      { data: null, error: null, count: 1 }, // delete-вызов (только c2)
    ];
    orderResults = [{ data: [{ user_id: "u1" }], error: null }];

    const res = await cleanupAbandonedCarts(30);

    expect(res.success).toBe(true);
    expect(res.recordsAffected).toBe(1);
    expect(filterCalls).toContainEqual({
      table: "orders",
      op: "in",
      col: "user_id",
      val: ["u1", "u2"],
    });
    // Удалена только корзина пользователя БЕЗ недавних заказов
    expect(filterCalls).toContainEqual({ table: "cart_items", op: "in", col: "id", val: ["c2"] });
  });

  it("пользователи без недавних заказов: корзины удаляются", async () => {
    cartResults = [
      { data: [{ id: "c1", user_id: "u1" }, { id: "c2", user_id: "u2" }], error: null },
      { data: null, error: null, count: 2 },
    ];
    orderResults = [{ data: [], error: null }];

    const res = await cleanupAbandonedCarts(30);

    expect(res.success).toBe(true);
    expect(res.recordsAffected).toBe(2);
    expect(filterCalls).toContainEqual({
      table: "cart_items",
      op: "in",
      col: "id",
      val: ["c1", "c2"],
    });
  });

  it("нет старых корзин — orders вообще не запрашивается", async () => {
    cartResults = [{ data: [], error: null }];

    const res = await cleanupAbandonedCarts(30);

    expect(res.success).toBe(true);
    expect(res.recordsAffected).toBe(0);
    expect(filterCalls.filter((c) => c.table === "orders")).toHaveLength(0);
  });
});
