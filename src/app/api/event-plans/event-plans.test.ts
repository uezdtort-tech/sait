/**
 * Gate 19 (Batch 3): тесты Event Planner.
 *  - computePlanTotals: отменённые/отклонённые компоненты не считаются,
 *    подтверждённые считаются отдельно (частично подтверждённый план — штатно);
 *  - POST /api/event-plans: 401 без сессии, 422 на пустой title,
 *    бюджет ₽ → копейки, owner строго из JWT (не из тела);
 *  - PATCH item: недопустимые переходы статуса отклоняются (cancelled терминален),
 *    чужой план → 404;
 *  - POST item: невалидный itemType → 422.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";

// --- герметичные моки (vi.hoisted: фабрика vi.mock поднимается выше констант) ---
const { fromMock, insertResults, maybeResults } = vi.hoisted(() => {
  const insertResults = new Map<string, { data: unknown; error: unknown }>();
  const maybeResults = new Map<string, { data: unknown; error: unknown }>();
  const fromMock = vi.fn();
  return { fromMock, insertResults, maybeResults };
});

vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: { from: fromMock } }));

const getUserFromRequest = vi.fn();
vi.mock("@/lib/auth", () => ({
  getUserFromRequest: (...args: unknown[]) => getUserFromRequest(...args),
}));

import { POST as createPlan, computePlanTotals } from "./route";
import { POST as addItem } from "./[id]/items/route";
import { PATCH as patchItem, isItemStatusTransitionAllowed } from "./[id]/items/[itemId]/route";

const USER = { id: "user-1", roles: ["CUSTOMER"], email: "u@test.local" };

function jsonReq(url: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  insertResults.clear();
  maybeResults.clear();
});

describe("computePlanTotals", () => {
  it("исключает cancelled/declined, подтверждённые считает отдельно", () => {
    const totals = computePlanTotals([
      { price_coplan: 100000, status: "draft" },
      { price_coplan: 200000, status: "requested" },
      { price_coplan: 300000, status: "confirmed" },
      { price_coplan: 999999, status: "cancelled" },
      { price_coplan: 888888, status: "declined" },
    ] as Parameters<typeof computePlanTotals>[0]);
    expect(totals.itemsTotalCoplan).toBe(600000);
    expect(totals.confirmedTotalCoplan).toBe(300000);
    expect(totals.confirmedCount).toBe(1);
    expect(totals.activeCount).toBe(3);
  });

  it("пустой план → нули", () => {
    const t = computePlanTotals([]);
    expect(t.itemsTotalCoplan).toBe(0);
    expect(t.activeCount).toBe(0);
  });
});

describe("isItemStatusTransitionAllowed", () => {
  it("cancelled терминален", () => {
    expect(isItemStatusTransitionAllowed("cancelled", "requested")).toBe(false);
    expect(isItemStatusTransitionAllowed("cancelled", "confirmed")).toBe(false);
  });
  it("заявку после отказа можно повторить", () => {
    expect(isItemStatusTransitionAllowed("declined", "requested")).toBe(true);
  });
  it("переход в несуществующий статус запрещён", () => {
    expect(isItemStatusTransitionAllowed("draft", "expired")).toBe(false);
  });
  it("обычные переходы разрешены", () => {
    expect(isItemStatusTransitionAllowed("draft", "requested")).toBe(true);
    expect(isItemStatusTransitionAllowed("requested", "confirmed")).toBe(true);
    expect(isItemStatusTransitionAllowed("confirmed", "cancelled")).toBe(true);
  });
});

describe("POST /api/event-plans", () => {
  it("401 без аутентификации", async () => {
    getUserFromRequest.mockResolvedValue(null);
    const res = await createPlan(jsonReq("http://localhost/api/event-plans", { title: "x" }));
    expect(res.status).toBe(401);
  });

  it("422 на пустой title", async () => {
    getUserFromRequest.mockResolvedValue(USER);
    const res = await createPlan(jsonReq("http://localhost/api/event-plans", { title: "   " }));
    expect(res.status).toBe(422);
  });

  it("создаёт план: бюджет ₽→копейки, user_id из JWT (тело не влияет)", async () => {
    getUserFromRequest.mockResolvedValue(USER);
    let captured: Record<string, unknown> | null = null;
    fromMock.mockImplementation((table: string) => {
      const b = {
        _table: table,
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn(async () => ({ data: null, error: null })),
        single: vi.fn(async () => ({ data: captured, error: null })),
        insert: vi.fn((row: Record<string, unknown>) => {
          captured = row as Record<string, unknown>;
          return b;
        }),
        update: vi.fn().mockReturnThis(),
        delete: vi.fn().mockReturnThis(),
      };
      return b;
    });
    const res = await createPlan(
      jsonReq("http://localhost/api/event-plans", {
        title: "Юбилей",
        budget: 1500.55,
        guestsCount: 30,
        eventDate: "2026-12-31",
        // попытка подменить владельца через тело — должна игнорироваться
        user_id: "attacker-uuid",
      })
    );
    expect(res.status).toBe(201);
    expect(captured).toBeTruthy();
    expect(captured!.user_id).toBe("user-1");
    expect(captured!.budget_coplan).toBe(150055);
    expect(captured!.guests_count).toBe(30);
    expect(captured!.event_date).toBe("2026-12-31");
  });
});

describe("POST /api/event-plans/[id]/items", () => {
  it("404 для чужого плана", async () => {
    getUserFromRequest.mockResolvedValue(USER);
    fromMock.mockImplementation((table: string) => {
      const b = {
        _table: table,
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn(async () => ({ data: null, error: null })), // план не найден/чужой
        single: vi.fn(async () => ({ data: null, error: null })),
        insert: vi.fn().mockReturnThis(),
        update: vi.fn().mockReturnThis(),
        delete: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
      };
      return b;
    });
    const res = await addItem(
      jsonReq("http://localhost/api/event-plans/plan-x/items", { itemType: "service", title: "Торт" }),
      { params: Promise.resolve({ id: "plan-x" }) }
    );
    expect(res.status).toBe(404);
  });

  it("422 на невалидный itemType", async () => {
    getUserFromRequest.mockResolvedValue(USER);
    fromMock.mockImplementation((table: string) => {
      const b = {
        _table: table,
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn(async () => ({ data: { id: "plan-x", user_id: "user-1" }, error: null })),
        single: vi.fn(async () => ({ data: null, error: null })),
        insert: vi.fn().mockReturnThis(),
        update: vi.fn().mockReturnThis(),
        delete: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
      };
      return b;
    });
    const res = await addItem(
      jsonReq("http://localhost/api/event-plans/plan-x/items", { itemType: "hacker", title: "Торт" }),
      { params: Promise.resolve({ id: "plan-x" }) }
    );
    expect(res.status).toBe(422);
  });

  it("добавляет компонент: цена ₽→копейки", async () => {
    getUserFromRequest.mockResolvedValue(USER);
    let captured: Record<string, unknown> | null = null;
    fromMock.mockImplementation((table: string) => {
      const b = {
        _table: table,
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn(async () =>
          table === "event_plans" ? { data: { id: "plan-x", user_id: "user-1" }, error: null } : { data: null, error: null }
        ),
        single: vi.fn(async () => ({ data: captured, error: null })),
        insert: vi.fn((row: Record<string, unknown>) => {
          captured = row as Record<string, unknown>;
          return b;
        }),
        update: vi.fn().mockReturnThis(),
        delete: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
      };
      return b;
    });
    const res = await addItem(
      jsonReq("http://localhost/api/event-plans/plan-x/items", { itemType: "venue", title: "Лофт", price: 12000 }),
      { params: Promise.resolve({ id: "plan-x" }) }
    );
    expect(res.status).toBe(201);
    expect(captured!.price_coplan).toBe(1200000);
    expect(captured!.plan_id).toBe("plan-x");
    expect(captured!.status).toBe("draft");
  });
});

describe("PATCH /api/event-plans/[id]/items/[itemId]", () => {
  function mockOwnedItem(status: string) {
    fromMock.mockImplementation((table: string) => {
      const b = {
        _table: table,
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn(async () => {
          if (table === "event_plans") return { data: { id: "plan-x" }, error: null };
          if (table === "event_plan_items" && (b as { _mode?: string })._mode !== "update-result")
            return { data: { id: "item-1", plan_id: "plan-x", status }, error: null };
          return { data: null, error: null };
        }),
        single: vi.fn(async () => ({ data: { id: "item-1", status: "confirmed" }, error: null })),
        insert: vi.fn().mockReturnThis(),
        update: vi.fn().mockReturnThis(),
        delete: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
      };
      return b;
    });
  }

  it("422: недопустимый переход cancelled → requested", async () => {
    getUserFromRequest.mockResolvedValue(USER);
    mockOwnedItem("cancelled");
    const res = await patchItem(
      new NextRequest("http://localhost/x", {
        method: "PATCH",
        body: JSON.stringify({ status: "requested" }),
        headers: { "Content-Type": "application/json" },
      }),
      { params: Promise.resolve({ id: "plan-x", itemId: "item-1" }) }
    );
    expect(res.status).toBe(422);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toContain("недопустимый переход");
  });

  it("404: компонент чужого плана недоступен", async () => {
    getUserFromRequest.mockResolvedValue(USER);
    fromMock.mockImplementation((table: string) => {
      const b = {
        _table: table,
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn(async () => ({ data: null, error: null })),
        single: vi.fn(async () => ({ data: null, error: null })),
        insert: vi.fn().mockReturnThis(),
        update: vi.fn().mockReturnThis(),
        delete: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
      };
      return b;
    });
    const res = await patchItem(
      new NextRequest("http://localhost/x", {
        method: "PATCH",
        body: JSON.stringify({ status: "confirmed" }),
        headers: { "Content-Type": "application/json" },
      }),
      { params: Promise.resolve({ id: "plan-stranger", itemId: "item-9" }) }
    );
    expect(res.status).toBe(404);
  });
});
