/**
 * Интеграционный (in-process HTTP) тест /api/b2b/orders — Gate 20 G6-g.
 *
 * G6-g (этот файл): паритет /api/orders (G6-b/G6-d):
 *   • товар не найден / не опубликован → 422 со списком проблемных позиций
 *     (раньше — молчаливый continue: заказ уходил МЕНЬШЕ ожидаемого без
 *     объяснения, а draft-товар спокойно попадал в оптовый заказ);
 *   • сбой вставки order_items → компенсирующий delete заказа (раньше
 *     заказ-сирота без позиций оставался жить).
 *
 * Паттерн — orders/route.test.ts (G6-b): моки @/lib/supabase/admin
 * (герметичный query-builder), @/lib/auth, @/lib/role-guards — без сети и БД.
 *
 * @vitest-environment node
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// --- Состояние фейковой БД ---
export const state = {
  products: [] as Array<Record<string, unknown>>,
  wholesalePrices: [] as Array<Record<string, unknown>>,
  orders: [] as Array<Record<string, unknown>>,
  /** все заказы в БД для GET (независимо от фильтров) */
  allItems: [] as Array<Record<string, unknown>>,
  confectioners: [] as Array<Record<string, unknown>>,
  orderItemsInserts: [] as Array<Record<string, unknown>>,
  deletedOrderIds: [] as string[],
  itemsInsertError: null as { message: string } | null,
};

export const productRow = {
  id: "prod-1",
  title: "Торт «Медовик» (опт)",
  price: 2000,
  images: ["https://img.test/1.jpg"],
  status: "published",
};

// --- Фейковый supabaseAdmin (герметичный query-builder) ---
vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: {
    from: vi.fn((table: string) => {
      const rec = {
        table,
        filters: [] as Array<[string, unknown]>,
        insertPayload: undefined as unknown,
        isDelete: false,
      };

      const handleMaybeSingle = (): Promise<{ data: unknown; error: unknown }> => {
        if (table === "products") {
          const idFilter = rec.filters.find(([col]) => col === "id");
          const product =
            state.products.find((p) => p.id === idFilter?.[1]) ?? null;
          return Promise.resolve({ data: product, error: null });
        }
        return Promise.resolve({ data: null, error: null });
      };

      const handleSingle = (): Promise<{ data: unknown; error: unknown }> => {
        if (table === "orders" && rec.insertPayload) {
          const id = `order-${state.orders.length + 1}`;
          const row = {
            ...(rec.insertPayload as Record<string, unknown>),
            id,
          };
          state.orders.push(row);
          return Promise.resolve({
            data: {
              id,
              number: (rec.insertPayload as Record<string, unknown>).number,
            },
            error: null,
          });
        }
        return Promise.resolve({ data: null, error: null });
      };

      const handleAwait = (): { data: unknown; error: unknown } => {
        if (table === "wholesale_prices") {
          // lte("minQuantity", qty) — единственный числовой фильтр роута
          const lte = rec.filters.find(([col]) => col === "minQuantity");
          const qty = lte ? Number(lte[1]) : Infinity;
          const rows = state.wholesalePrices.filter(
            (w) => Number((w as { minQuantity: number }).minQuantity) <= qty
          );
          return { data: rows, error: null };
        }
        if (table === "order_items") {
          if (rec.insertPayload) {
            state.orderItemsInserts.push(
              rec.insertPayload as Record<string, unknown>
            );
            return { data: null, error: state.itemsInsertError };
          }
          return { data: state.allItems, error: null };
        }
        if (table === "orders") {
          if (rec.isDelete) {
            const idFilter = rec.filters.find(([col]) => col === "id");
            if (idFilter) state.deletedOrderIds.push(String(idFilter[1]));
            return { data: null, error: null };
          }
          if (rec.insertPayload) return handleSingle() as unknown as { data: unknown; error: unknown };
          // GET-листинг: отдаём все заказы (фильтры user_id/number — тест
          // наполняет state.orders согласованно)
          return { data: state.orders, error: null };
        }
        if (table === "confectioners") {
          return { data: state.confectioners, error: null };
        }
        return { data: null, error: null };
      };

      const api: Record<string, unknown> = {
        select: () => api,
        eq: (col: string, val: unknown) => {
          rec.filters.push([col, val]);
          return api;
        },
        like: () => api,
        in: () => api,
        lte: (col: string, val: unknown) => {
          rec.filters.push([col, val]);
          return api;
        },
        order: () => api,
        limit: () => api,
        insert: (payload: unknown) => {
          rec.insertPayload = payload;
          return api;
        },
        delete: () => {
          rec.isDelete = true;
          return api;
        },
        single: () => handleSingle(),
        maybeSingle: () => handleMaybeSingle(),
        then: (resolve: (v: unknown) => void) => resolve(handleAwait()),
      };
      return api;
    }),
  },
}));

vi.mock("@/lib/auth", () => ({
  getUserFromRequest: vi.fn(() =>
    Promise.resolve({
      id: "b2b-user-1",
      userId: "b2b-user-1",
      roles: ["CORPORATE_CLIENT"],
      name: "ООО Тест",
      email: "b2b@test.local",
    })
  ),
}));

vi.mock("@/lib/role-guards", () => ({
  requireAnyRole: vi.fn(() => Promise.resolve(null)),
}));

import { GET, POST } from "./route";

function makeRequest(body?: unknown, method: "GET" | "POST" = "POST"): NextRequest {
  return new NextRequest("http://localhost:3000/api/b2b/orders", {
    method,
    headers: { "content-type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

export function baseBody(): Record<string, unknown> {
  return {
    items: [{ productId: "prod-1", quantity: 10 }],
    deliveryDate: "2026-09-15",
    deliveryAddress: "г. Москва, ул. Складская, 5",
    comment: "Доставка до 12:00",
  };
}

export function resetState() {
  state.products = [{ ...productRow }];
  state.wholesalePrices = [
    { id: "wp-1", productId: "prod-1", minQuantity: 10, price: 1500, isActive: true },
  ];
  state.orders = [];
  state.allItems = [];
  state.confectioners = [];
  state.orderItemsInserts = [];
  state.deletedOrderIds = [];
  state.itemsInsertError = null;
}

describe("POST /api/b2b/orders: happy path и оптовые цены", () => {
  beforeEach(resetState);

  it("qty ≥ порога → оптовая цена, заказ с номером B2B- и payment_method=invoice", async () => {
    const res = await POST(makeRequest(baseBody()));
    expect(res.status).toBe(201);
    const body = await res.json();
    // 10 × 1500 (опт)
    expect(body.order.total).toBe(15000);
    expect(body.order.number).toMatch(/^B2B-/);
    const insert = state.orders[0] as Record<string, unknown>;
    expect(insert.payment_method).toBe("invoice");
    expect(state.orderItemsInserts).toHaveLength(1);
  });

  it("qty ниже оптового порога → розничная цена", async () => {
    const body = baseBody();
    body.items = [{ productId: "prod-1", quantity: 2 }];
    const res = await POST(makeRequest(body));
    expect(res.status).toBe(201);
    // 2 × 2000 (розница)
    expect((await res.json()).order.total).toBe(4000);
  });
});

describe("POST /api/b2b/orders: невалидные позиции → 422 со списком (G6-g a/b)", () => {
  beforeEach(resetState);

  it("товар не найден → 422 + invalidItems, заказ НЕ создаётся (раньше — молчаливый skip)", async () => {
    const body = baseBody();
    body.items = [{ productId: "prod-ghost", quantity: 10 }];
    const res = await POST(makeRequest(body));
    expect(res.status).toBe(422);
    const payload = await res.json();
    expect(payload.error).toContain("prod-ghost");
    expect(payload.invalidItems).toEqual([
      { productId: "prod-ghost", reason: "товар не найден" },
    ]);
    expect(state.orders).toHaveLength(0);
  });

  it("товар не опубликован (status=draft) → 422 «товар не опубликован» (раньше draft попадал в оптовый заказ)", async () => {
    state.products = [{ ...productRow, status: "draft" }];
    const res = await POST(makeRequest(baseBody()));
    expect(res.status).toBe(422);
    const payload = await res.json();
    expect(payload.error).toContain("не опубликован");
    expect(payload.invalidItems).toEqual([
      { productId: "prod-1", reason: "товар не опубликован (status=draft)" },
    ]);
    expect(state.orders).toHaveLength(0);
  });

  it("частично валидная корзина: валидная + несуществующая → 422, сумма не считается по частичному набору", async () => {
    state.products = [
      { ...productRow },
      { ...productRow, id: "prod-2", title: "Эклеры" },
    ];
    const body = baseBody();
    body.items = [
      { productId: "prod-1", quantity: 10 },
      { productId: "prod-ghost", quantity: 5 },
    ];
    const res = await POST(makeRequest(body));
    expect(res.status).toBe(422);
    const payload = await res.json();
    expect(payload.invalidItems).toEqual([
      { productId: "prod-ghost", reason: "товар не найден" },
    ]);
    expect(state.orders).toHaveLength(0);
    expect(state.orderItemsInserts).toHaveLength(0);
  });
});

describe("POST /api/b2b/orders: компенсация заказа-сироты (G6-g c)", () => {
  beforeEach(() => {
    resetState();
    vi.clearAllMocks();
  });

  it("сбой вставки order_items → заказ удалён (компенсация), 500 (раньше сирота оставалась жить)", async () => {
    state.itemsInsertError = { message: "insert failed (test)" };
    const res = await POST(makeRequest(baseBody()));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toContain("позиций");
    expect(state.orders).toHaveLength(1);
    expect(state.deletedOrderIds).toEqual([state.orders[0].id]);
  });

  it("успешная вставка позиций → компенсации нет", async () => {
    const res = await POST(makeRequest(baseBody()));
    expect(res.status).toBe(201);
    expect(state.deletedOrderIds).toHaveLength(0);
  });
});

describe("GET /api/b2b/orders: листинг и обогащение", () => {
  beforeEach(resetState);

  it("пустой список → 200 { orders: [], total: 0 }", async () => {
    const res = await GET(makeRequest(undefined, "GET"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.orders).toEqual([]);
    expect(body.total).toBe(0);
  });

  it("заказ обогащается items и businessName кондитера (по userId — канон 0034)", async () => {
    state.orders = [
      {
        id: "order-1",
        number: "B2B-2026-000001",
        status: "PENDING",
        total: 15000,
        confectioner_id: "conf-user-uuid",
      },
    ];
    state.allItems = [
      { id: "item-1", order_id: "order-1", title: "Торт", quantity: 10, price: 1500 },
    ];
    state.confectioners = [
      { userId: "conf-user-uuid", businessName: "Кондитерская «Уют»" },
    ];
    const res = await GET(makeRequest(undefined, "GET"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total).toBe(1);
    expect(body.orders[0].items).toHaveLength(1);
    expect(body.orders[0].confectioner.business_name).toBe("Кондитерская «Уют»");
  });
});
