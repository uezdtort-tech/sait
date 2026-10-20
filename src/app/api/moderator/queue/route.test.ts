/**
 * Gate 20 G8: GET /api/moderator/queue — честная пустая очередь.
 *
 * Раньше при пустой БД роут подменял items на 6 фейковых mock-элементов
 * с «рабочими» кнопками approve/reject — модератор видел выдуманные данные.
 * Контракт после фикса: пустая очередь → items: [], stats.total: 0,
 * никаких "mock-*" id; ошибки отдельного источника не блокируют остальные.
 *
 * @vitest-environment node
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {
        select: () => b,
        order: () => b,
        limit: () => b,
        eq: () => b,
        neq: () => b,
        in: () => b,
        // Все источники пусты
        then: (resolve: (v: { data: null; error: null }) => void) =>
          resolve({ data: null, error: null }),
      };
      return b;
    }),
  },
}));

const getUserFromRequest = vi.fn();
vi.mock("@/lib/auth", () => ({
  getUserFromRequest: (...args: unknown[]) => getUserFromRequest(...args),
}));

import { GET } from "./route";

const MODERATOR = {
  id: "mod-uuid-1",
  userId: "mod-uuid-1",
  roles: ["MODERATOR"],
};

function makeRequest(query = "?status=pending"): NextRequest {
  return new NextRequest(`http://localhost:3000/api/moderator/queue${query}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  getUserFromRequest.mockResolvedValue(MODERATOR);
});

describe("GET /api/moderator/queue — honest empty state (Gate 20 G8)", () => {
  it("пустая БД → items: [] и stats.total: 0, без фейковых mock-items", async () => {
    const res = await GET(makeRequest());
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.items).toEqual([]);
    expect(json.stats.total).toBe(0);
    expect(json.stats.byType).toEqual({
      review: 0,
      filling: 0,
      recipe: 0,
      confectioner: 0,
      organization: 0,
      banner: 0,
    });
    // Регрессия на старый mock-фолбэк: ни одного item с id "mock-*"
    expect(JSON.stringify(json)).not.toContain("mock-");
  });

  it("вызов без auth → 401 (контракт не ослаблен)", async () => {
    getUserFromRequest.mockResolvedValue(null);
    const res = await GET(makeRequest());
    expect(res.status).toBe(401);
  });

  it("пользователь без роли модератора → 403", async () => {
    getUserFromRequest.mockResolvedValue({ ...MODERATOR, roles: ["CUSTOMER"] });
    const res = await GET(makeRequest());
    expect(res.status).toBe(403);
  });
});
