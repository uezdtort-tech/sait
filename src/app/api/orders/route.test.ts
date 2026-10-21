/**
 * Интеграционный (in-process HTTP) тест POST /api/orders — Gate 20 G6.
 *
 * G6-b (этот файл): published-check + отказ по невалидным позициям.
 *   • товар не опубликован (status != "published") → 422 с понятным сообщением
 *     (раньше draft-товар спокойно попадал в заказ);
 *   • товар не найден в БД → 422 со списком проблемных позиций (раньше —
 *     молчаливый skip: заказ выходил меньше ожидаемого без объяснения).
 *
 * Паттерн — checkout-тест Fix-B (42d9983): моки @/lib/supabase/admin (герметичный
 * query-builder), @/lib/auth, @/lib/anti-fraud, @/lib/confectioner-tariff,
 * @/lib/promo-codes, @/lib/loyalty, @/lib/n8n, @/lib/ops/events, @/lib/notifications,
 * @/lib/chat-automation, @/lib/telegram-bot, @/lib/yandex-metrika, @/lib/email —
 * без сети и БД.
 *
 * @vitest-environment node
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// --- Состояние фейковой БД ---
export const state = {
  products: [] as Array<Record<string, unknown>>,
  orders: [] as Array<Record<string, unknown>>,
  /** очередь ошибок на каждый insert в orders (null — успех) */
  orderInsertErrors: [] as Array<{ code?: string; message: string } | null>,
  /** номер из payload каждой ПОПЫТКИ insert в orders (успешной или нет) — для G6-f */
  orderInsertAttempts: [] as string[],
  itemsInsertError: null as { message: string } | null,
  orderItemsInserts: [] as Array<Record<string, unknown>>,
  deletedOrderIds: [] as string[],
  /** число обращений к promo_codes из РОУТА (validatePromoCode замокан) */
  promoCodesTouched: 0,
  /** бонусный баланс профиля (maybeSingle для profiles) */
  profileBonusBalance: 0,
  /** хук перед каждым insert в orders (эмуляция параллельного победителя); fire-once */
  onOrdersInsert: null as null | ((payload: Record<string, unknown>) => void),
};

export const productRow = {
  id: "prod-1",
  title: "Торт «Медовик»",
  price: 2000,
  images: ["https://img.test/1.jpg"],
  confectioner_id: "conf-uuid-1",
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
        updatePayload: undefined as unknown,
        isDelete: false,
      };

      const handleSingle = (): Promise<{ data: unknown; error: unknown }> => {
        if (table === "orders" && rec.insertPayload) {
          state.orderInsertAttempts.push(
            String((rec.insertPayload as Record<string, unknown>).number)
          );
          if (state.onOrdersInsert) {
            const hook = state.onOrdersInsert;
            state.onOrdersInsert = null; // fire-once
            hook(rec.insertPayload as Record<string, unknown>);
          }
          const err = state.orderInsertErrors.shift() ?? null;
          if (err) return Promise.resolve({ data: null, error: err });
          const id = `order-${state.orders.length + 1}`;
          const row = {
            ...(rec.insertPayload as Record<string, unknown>),
            id,
            created_at: new Date().toISOString(),
          };
          state.orders.push(row);
          return Promise.resolve({
            data: { id, number: (rec.insertPayload as Record<string, unknown>).number },
            error: null,
          });
        }
        return Promise.resolve({ data: null, error: null });
      };

      const handleAwait = (): { data: unknown; error: unknown } => {
        if (table === "products") return { data: state.products, error: null };
        if (table === "orders") {
          if (rec.isDelete) {
            const idFilter = rec.filters.find(([col]) => col === "id");
            if (idFilter) state.deletedOrderIds.push(String(idFilter[1]));
            return { data: null, error: null };
          }
          if (rec.insertPayload) return handleSingle() as unknown as { data: unknown; error: unknown };
          // pre-check / race-resolution: отдаём все заказы — фильтры по
          // user_id/created_at применяются тестом через наполнение state.orders
          return { data: state.orders, error: null };
        }
        if (table === "order_items") {
          if (rec.insertPayload) {
            state.orderItemsInserts.push(rec.insertPayload as Record<string, unknown>);
            return { data: null, error: state.itemsInsertError };
          }
          return { data: [], error: null };
        }
        if (table === "promo_codes") {
          state.promoCodesTouched += 1;
          return { data: null, error: null };
        }
        return { data: null, error: null };
      };

      const handleMaybeSingle = (): Promise<{ data: unknown; error: unknown }> => {
        if (table === "profiles")
          return Promise.resolve({ data: { bonus_balance: state.profileBonusBalance }, error: null });
        return Promise.resolve({ data: null, error: null });
      };

      const api: Record<string, unknown> = {
        select: () => api,
        eq: (col: string, val: unknown) => {
          rec.filters.push([col, val]);
          return api;
        },
        in: (col: string, val: unknown) => {
          rec.filters.push([col, val]);
          return api;
        },
        gte: () => api,
        lte: () => api,
        or: () => api,
        order: () => api,
        limit: () => api,
        insert: (payload: unknown) => {
          rec.insertPayload = payload;
          return api;
        },
        update: (payload: unknown) => {
          rec.updatePayload = payload;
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
      id: "user-1",
      userId: "user-1",
      roles: ["CUSTOMER"],
      name: "Тест Тестов",
      email: "customer@test.local",
    })
  ),
}));

vi.mock("@/lib/anti-fraud", () => ({
  checkFraudLimit: vi.fn(() =>
    Promise.resolve({ allowed: true, resetAt: Date.now() + 3_600_000, reason: "" })
  ),
}));

vi.mock("@/lib/confectioner-tariff", () => ({
  resolveConfectionerTariff: vi.fn(() =>
    Promise.resolve({ confectionerId: null, tariff: null, commissionRate: null, legalStatus: null })
  ),
}));

vi.mock("@/lib/promo-codes", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  validatePromoCode: vi.fn(() =>
    Promise.resolve({ valid: false, reason: "промокоды отключены в этом тесте" })
  ),
  applyPromoCodeToOrder: vi.fn(() => Promise.resolve()),
}));

vi.mock("@/lib/loyalty", () => ({
  redeemPoints: vi.fn(() =>
    Promise.resolve({ redeemedPoints: 0, discountRub: 0, newBalance: 0 })
  ),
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

vi.mock("@/lib/chat-automation", () => ({
  ensureOrderChatRoom: vi.fn(() => Promise.resolve("room-1")),
}));

vi.mock("@/lib/telegram-bot", () => ({
  notifyNewOrder: vi.fn(() => Promise.resolve({ ok: true })),
}));

vi.mock("@/lib/yandex-metrika", () => ({
  trackEventServer: vi.fn(() => Promise.resolve({ ok: true })),
}));

vi.mock("@/lib/email", () => ({
  sendTemplateEmail: vi.fn(() => Promise.resolve({ ok: true })),
}));

import { POST } from "./route";
import { emitEvent } from "@/lib/n8n";
import { applyPromoCodeToOrder, validatePromoCode } from "@/lib/promo-codes";
import { redeemPoints } from "@/lib/loyalty";

export function makePostRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost:3000/api/orders", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function baseBody(): Record<string, unknown> {
  return {
    items: [{ productId: "prod-1", quantity: 2 }],
    deliveryAddress: "г. Москва, ул. Тестовая, 1",
    deliveryCost: 350,
  };
}

export function resetState() {
  state.products = [{ ...productRow }];
  state.orders = [];
  state.orderInsertErrors = [];
  state.orderInsertAttempts = [];
  state.itemsInsertError = null;
  state.orderItemsInserts = [];
  state.deletedOrderIds = [];
  state.promoCodesTouched = 0;
  state.profileBonusBalance = 0;
  state.onOrdersInsert = null;
}

describe("POST /api/orders: published-check и невалидные позиции (G6-b)", () => {
  beforeEach(resetState);

  it("опубликованный товар → заказ создаётся, цена из БД", async () => {
    const res = await POST(makePostRequest(baseBody()));
    expect(res.status).toBe(201);
    const body = await res.json();
    // 2 × 2000 + 350 доставка
    expect(body.order.total).toBe(4350);
    expect(state.orders).toHaveLength(1);
    expect(state.orderItemsInserts).toHaveLength(1);
  });

  it("товар не опубликован (status=draft) → 422 с названием проблемы, заказ НЕ создаётся", async () => {
    state.products = [{ ...productRow, status: "draft" }];
    const res = await POST(makePostRequest(baseBody()));
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error).toContain("не опубликован");
    expect(body.error).toContain("prod-1");
    expect(body.invalidItems).toEqual([
      { productId: "prod-1", reason: "товар не опубликован (status=draft)" },
    ]);
    expect(state.orders).toHaveLength(0);
  });

  it("товар не найден в БД → 422 со списком проблемных (раньше — молчаливый skip)", async () => {
    state.products = [];
    const res = await POST(makePostRequest(baseBody()));
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error).toContain("товар не найден");
    expect(body.invalidItems).toEqual([{ productId: "prod-1", reason: "товар не найден" }]);
    expect(state.orders).toHaveLength(0);
  });

  it("частично валидная корзина: валидная позиция + несуществующая → 422 (раньше заказ выходил меньше)", async () => {
    state.products = [{ ...productRow }];
    const body = baseBody();
    body.items = [
      { productId: "prod-1", quantity: 1 },
      { productId: "prod-ghost", quantity: 5 },
    ];
    const res = await POST(makePostRequest(body));
    expect(res.status).toBe(422);
    expect(state.orders).toHaveLength(0);
  });
});

describe("POST /api/orders: серверная валидация deliveryCost (G6-c)", () => {
  beforeEach(resetState);

  it("доставка выше потолка (5001₽) → 422, заказ НЕ создаётся (раньше — молчаливый clamp до 5000)", async () => {
    const body = baseBody();
    body.deliveryCost = 5001;
    const res = await POST(makePostRequest(body));
    expect(res.status).toBe(422);
    const payload = await res.json();
    expect(payload.error).toContain("стоимость доставки");
    expect(state.orders).toHaveLength(0);
  });

  it("отрицательная доставка и нечисловое значение → 422 (раньше −5 превращался в 0)", async () => {
    const neg = baseBody();
    neg.deliveryCost = -5;
    const resNeg = await POST(makePostRequest(neg));
    expect(resNeg.status).toBe(422);
    expect(state.orders).toHaveLength(0);

    resetState();
    const nan = baseBody();
    nan.deliveryCost = "дорого";
    const resNan = await POST(makePostRequest(nan));
    expect(resNan.status).toBe(422);
    expect(state.orders).toHaveLength(0);
  });

  it("граница диапазона: 0 и 5000 принимаются; отсутствие поля → 0", async () => {
    const zero = baseBody();
    zero.deliveryCost = 0;
    const resZero = await POST(makePostRequest(zero));
    expect(resZero.status).toBe(201);
    expect(state.orders[0].delivery_cost).toBe(0);

    resetState();
    const max = baseBody();
    max.deliveryCost = 5000;
    const resMax = await POST(makePostRequest(max));
    expect(resMax.status).toBe(201);
    expect(state.orders[0].delivery_cost).toBe(5000);

    resetState();
    const absent = baseBody();
    delete absent.deliveryCost;
    const resAbsent = await POST(makePostRequest(absent));
    expect(resAbsent.status).toBe(201);
    expect(state.orders[0].delivery_cost).toBe(0);
  });
});

describe("POST /api/orders: идемпотентность (G6-a)", () => {
  beforeEach(resetState);

  it("повтор с тем же Idempotency-Key → replay существующего заказа (200, без новой вставки)", async () => {
    const headers = { "content-type": "application/json", "Idempotency-Key": "idem-key-12345" };
    const first = await POST(
      new NextRequest("http://localhost:3000/api/orders", { method: "POST", headers, body: JSON.stringify(baseBody()) })
    );
    expect(first.status).toBe(201);
    const firstBody = await first.json();

    const second = await POST(
      new NextRequest("http://localhost:3000/api/orders", { method: "POST", headers, body: JSON.stringify(baseBody()) })
    );
    expect(second.status).toBe(200);
    const secondBody = await second.json();
    expect(secondBody.idempotentReplay).toBe(true);
    expect(secondBody.order.id).toBe(firstBody.order.id);
    // заказ по-прежнему один
    expect(state.orders).toHaveLength(1);
  });

  it("разные Idempotency-Key → два разных заказа", async () => {
    const h1 = { "content-type": "application/json", "Idempotency-Key": "idem-key-aaaaaa" };
    const h2 = { "content-type": "application/json", "Idempotency-Key": "idem-key-bbbbbb" };
    const r1 = await POST(new NextRequest("http://localhost:3000/api/orders", { method: "POST", headers: h1, body: JSON.stringify(baseBody()) }));
    const r2 = await POST(new NextRequest("http://localhost:3000/api/orders", { method: "POST", headers: h2, body: JSON.stringify(baseBody()) }));
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    expect(state.orders).toHaveLength(2);
  });

  it("без ключа: двойной клик (то же тело в пределах минуты) → replay авто-дедупа", async () => {
    const first = await POST(makePostRequest(baseBody()));
    expect(first.status).toBe(201);
    const firstBody = await first.json();

    const second = await POST(makePostRequest(baseBody()));
    expect(second.status).toBe(200);
    const secondBody = await second.json();
    expect(secondBody.idempotentReplay).toBe(true);
    expect(secondBody.order.id).toBe(firstBody.order.id);
    expect(state.orders).toHaveLength(1);
  });

  it("без ключа: другая корзина в ту же минуту → новый заказ (дедуп не срабатывает)", async () => {
    const first = await POST(makePostRequest(baseBody()));
    expect(first.status).toBe(201);
    const different = baseBody();
    different.items = [{ productId: "prod-1", quantity: 3 }];
    const second = await POST(makePostRequest(different));
    expect(second.status).toBe(201);
    expect(state.orders).toHaveLength(2);
    // авто-ключи разные
    const [o1, o2] = state.orders as Array<{ metadata: { idempotency_key: string } }>;
    expect(o1.metadata.idempotency_key).not.toBe(o2.metadata.idempotency_key);
    expect(o1.metadata.idempotency_key.startsWith("auto-")).toBe(true);
  });

  it("гонка параллельных POST: pre-check промахнулся, 23505 от индекса 0060 → race-resolution возвращает заказ-победитель", async () => {
    state.orderInsertErrors = [
      {
        code: "23505",
        message: 'duplicate key value violates unique constraint "uq_orders_idempotency"',
      },
    ];
    // Параллельный победитель фиксируется МЕЖДУ pre-check и insert:
    // хук вставляет его в БД перед обработкой нашей вставки
    state.onOrdersInsert = (payload) => {
      state.orders.push({
        ...(payload as Record<string, unknown>),
        id: "order-winner",
        number: "UK-2026-000042",
        created_at: new Date().toISOString(),
      });
    };
    const res = await POST(
      new NextRequest("http://localhost:3000/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json", "Idempotency-Key": "race-key-12345" },
        body: JSON.stringify(baseBody()),
      })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.idempotentReplay).toBe(true);
    expect(body.order.id).toBe("order-winner");
  });

  it("авто-ключ указывает на «мёртвый» заказ (CANCELLED) → ключ перечеканивается, заказ создаётся (не 500)", async () => {
    state.orderInsertErrors = [
      {
        code: "23505",
        message: 'duplicate key value violates unique constraint "uq_orders_idempotency"',
      },
    ];
    // В ту же минуту уже был заказ с этим авто-ключом, но он CANCELLED
    state.onOrdersInsert = (payload) => {
      state.orders.push({
        ...(payload as Record<string, unknown>),
        id: "order-dead",
        status: "CANCELLED",
        created_at: new Date().toISOString(),
      });
    };
    const res = await POST(makePostRequest(baseBody()));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.idempotentReplay).toBeUndefined();
    const created = state.orders.find((o) => o.id === body.order.id) as {
      metadata: { idempotency_key: string };
    };
    const dead = state.orders.find((o) => o.id === "order-dead") as {
      metadata: { idempotency_key: string };
    };
    // новый ключ — продолжение прежнего (перечекан), не совпадает с мёртвым
    expect(created.metadata.idempotency_key.startsWith(dead.metadata.idempotency_key)).toBe(true);
    expect(created.metadata.idempotency_key).not.toBe(dead.metadata.idempotency_key);
  });
});

describe("POST /api/orders: компенсация заказа-сироты при сбое вставки позиций (G6-d)", () => {
  beforeEach(() => {
    resetState();
    vi.clearAllMocks();
  });

  it("сбой вставки order_items → заказ удалён (компенсация), 500, фантомных событий нет", async () => {
    state.itemsInsertError = { message: "insert failed (test)" };
    const res = await POST(makePostRequest(baseBody()));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toContain("позиций");
    // заказ был вставлен и тут же удалён компенсацией
    expect(state.orders).toHaveLength(1);
    expect(state.deletedOrderIds).toEqual([state.orders[0].id]);
    // события order.created НЕ отправлялись (перенесены после вставки позиций)
    expect(emitEvent).not.toHaveBeenCalled();
  });

  it("успешная вставка позиций → заказ остаётся, order.created отправлен один раз", async () => {
    const res = await POST(makePostRequest(baseBody()));
    expect(res.status).toBe(201);
    expect(state.deletedOrderIds).toHaveLength(0);
    expect(emitEvent).toHaveBeenCalledTimes(1);
    expect(emitEvent).toHaveBeenCalledWith(
      "order.created",
      expect.objectContaining({ orderId: state.orders[0].id })
    );
  });
});

describe("POST /api/orders: retry номера заказа при коллизии (G6-f)", () => {
  beforeEach(() => {
    resetState();
    vi.clearAllMocks();
  });

  it("коллизия номера (23505 orders_number_key) ×2 → 3-я попытка с ДРУГИМ номером создаёт заказ (раньше — безусловный 500)", async () => {
    const dup = 'duplicate key value violates unique constraint "orders_number_key"';
    state.orderInsertErrors = [
      { code: "23505", message: dup },
      { code: "23505", message: dup },
      null,
    ];
    const res = await POST(makePostRequest(baseBody()));
    expect(res.status).toBe(201);
    // три попытки, все номера попарно различны
    expect(state.orderInsertAttempts).toHaveLength(3);
    const [n1, n2, n3] = state.orderInsertAttempts;
    expect(new Set([n1, n2, n3]).size).toBe(3);
    expect(state.orders).toHaveLength(1);
    expect(state.orders[0].number).toBe(n3);
  });

  it("все 3 повтора исчерпаны (4 коллизии подряд) → 500, заказ не создан, позиций нет", async () => {
    const dup = 'duplicate key value violates unique constraint "orders_number_key"';
    state.orderInsertErrors = [dup, dup, dup, dup].map((message) => ({
      code: "23505",
      message,
    }));
    const res = await POST(makePostRequest(baseBody()));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toContain("создании заказа");
    expect(state.orders).toHaveLength(0);
    expect(state.orderItemsInserts).toHaveLength(0);
    // 1 исходная + 3 retry — не больше
    expect(state.orderInsertAttempts).toHaveLength(4);
  });

  it("23505 по индексу идемпотентности (uq_orders_idempotency) с клиентским ключом НЕ расходует retry номера (не number-collision)", async () => {
    state.orderInsertErrors = [
      {
        code: "23505",
        message: 'duplicate key value violates unique constraint "uq_orders_idempotency"',
      },
    ];
    const res = await POST(
      new NextRequest("http://localhost:3000/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json", "Idempotency-Key": "client-key-777" },
        body: JSON.stringify(baseBody()),
      })
    );
    // победителя нет, клиентский ключ перечеканивать нельзя → 500,
    // НО попыток insert ровно одна (retry номера для этого класса не тратится)
    expect(res.status).toBe(500);
    expect(state.orderInsertAttempts).toHaveLength(1);
    expect(state.orders).toHaveLength(0);
  });
});

describe("POST /api/orders: промокод через applyPromoCodeToOrder (G6-e)", () => {
  beforeEach(() => {
    resetState();
    vi.clearAllMocks();
  });

  it("валидный промокод → applyPromoCodeToOrder(id, orderId, userId, discount); таблица promo_codes из роута не трогается", async () => {
    (validatePromoCode as ReturnType<typeof vi.fn>).mockResolvedValue({
      valid: true,
      promoCodeId: "promo-1",
      discountRub: 200,
    });
    const body = baseBody();
    body.promoCode = "welcome10"; // нормализуется к верхнему регистру
    const res = await POST(makePostRequest(body));
    expect(res.status).toBe(201);
    expect(applyPromoCodeToOrder).toHaveBeenCalledTimes(1);
    expect(applyPromoCodeToOrder).toHaveBeenCalledWith({
      code: "WELCOME10",
      promoCodeId: "promo-1",
      orderId: state.orders[0].id,
      discountRub: 200,
      userId: "user-1",
    });
    // read-modify-write удалён: ни select, ни update promo_codes из роута
    expect(state.promoCodesTouched).toBe(0);
    // скидка учтена в total: 2×2000 + 350 − 200
    expect(state.orders[0].total).toBe(4150);
  });

  it("сбой списания бонусов при промокоде: заказ CANCELLED, apply НЕ вызван, наивного декремента promo_codes нет", async () => {
    (validatePromoCode as ReturnType<typeof vi.fn>).mockResolvedValue({
      valid: true,
      promoCodeId: "promo-1",
      discountRub: 200,
    });
    (redeemPoints as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error("Недостаточно бонусов")
    );
    state.profileBonusBalance = 10000; // чтобы прошёл pre-flight resolveRedeemablePoints
    const body = baseBody();
    body.promoCode = "WELCOME10";
    body.bonusPointsToRedeem = 100;
    const res = await POST(makePostRequest(body));
    expect(res.status).toBe(400);
    // заказ отменён (status CANCELLED в update), промокод ещё не применялся —
    // прежний код здесь ВЫЧИТАЛ used_count (чужие использования)
    expect(applyPromoCodeToOrder).not.toHaveBeenCalled();
    expect(state.promoCodesTouched).toBe(0);
  });

  it("сбой applyPromoCodeToOrder не валит заказ (fail-safe, как в checkout)", async () => {
    (validatePromoCode as ReturnType<typeof vi.fn>).mockResolvedValue({
      valid: true,
      promoCodeId: "promo-1",
      discountRub: 200,
    });
    (applyPromoCodeToOrder as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error("rpc failed (test)")
    );
    const body = baseBody();
    body.promoCode = "WELCOME10";
    const res = await POST(makePostRequest(body));
    expect(res.status).toBe(201);
    expect(state.deletedOrderIds).toHaveLength(0);
  });
});
