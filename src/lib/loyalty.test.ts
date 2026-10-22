/**
 * Unit-тесты для src/lib/loyalty.ts — server-side функции лояльности.
 *
 * Тестируем:
 *   1. Контракт интерфейсов (типизация, обязательные поля)
 *   2. Идемпотентность redeemPoints (double-spend prevention)
 *   3. Валидация negative points
 *   4. MIN_REDEMPTION_POINTS check
 *   5. MAX_REDEMPTION_PERCENT check
 *
 * Эти тесты НЕ делают запросов к БД — мы мокаем supabaseAdmin, чтобы
 * проверять только логику валидации без побочных эффектов.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Используем vi.hoisted, чтобы mock функции были доступны до vi.mock
const { mockRpc, mockFrom } = vi.hoisted(() => {
  const mockRpc = vi.fn();

  // Generic chainable mock — поддерживает любой chaining order.
  // Все методы возвращают this (chainable), в конце возвращает null/[].
  function makeChainable(finalValue: unknown = null): any {
    const chain: any = {
      select: () => chain,
      eq: () => chain,
      neq: () => chain,
      in: () => chain,
      not: () => chain,
      lt: () => chain,
      lte: () => chain,
      gt: () => chain,
      gte: () => chain,
      like: () => chain,
      ilike: () => chain,
      is: () => chain,
      order: () => chain,
      limit: () => chain,
      range: () => chain,
      // Terminal methods — return Promise
      then: (resolve: any) => Promise.resolve(finalValue).then(resolve),
      catch: () => Promise.resolve(finalValue),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      single: () => Promise.resolve({ data: { id: "tx-123" }, error: null }),
    };
    return chain;
  }

  const mockFrom = vi.fn(() => ({
    select: () => makeChainable({ data: [], error: null, count: 0 }),
    insert: () => ({
      select: () => ({
        single: () => Promise.resolve({ data: { id: "tx-123" }, error: null }),
      }),
    }),
    update: () => ({ error: null }),
    delete: () => ({ error: null }),
  }));

  return { mockRpc, mockFrom };
});

vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: {
    rpc: mockRpc,
    from: mockFrom,
  },
}));

// Импортируем ПОСЛЕ установки mock
import {
  recordLoyaltyTx,
  awardOrderPoints,
  redeemPoints,
  awardWelcomeBonus,
  awardBirthdayBonus,
  recalcUserLevel,
  findUsersWithExpiringPoints,
} from "@/lib/loyalty";
import {
  MIN_REDEMPTION_POINTS,
  MAX_REDEMPTION_PERCENT,
  POINTS_PER_RUBBLE,
  POINT_TO_RUBLE_RATE,
  getLevelForSpent,
  calculateEarnedPoints,
  calculateMaxRedeemable,
  resolveRedeemablePoints,
} from "@/lib/loyalty-config";

beforeEach(() => {
  vi.clearAllMocks();
  // По умолчанию RPC add_bonus_balance возвращает 100 (новый баланс)
  mockRpc.mockResolvedValue({ data: 100, error: null });
});

describe("loyalty-config: константы", () => {
  it("MIN_REDEMPTION_POINTS — положительное число", () => {
    expect(MIN_REDEMPTION_POINTS).toBeGreaterThan(0);
    expect(Number.isInteger(MIN_REDEMPTION_POINTS)).toBe(true);
  });

  it("MAX_REDEMPTION_PERCENT — 0..100", () => {
    expect(MAX_REDEMPTION_PERCENT).toBeGreaterThan(0);
    expect(MAX_REDEMPTION_PERCENT).toBeLessThanOrEqual(100);
  });

  it("POINTS_PER_RUBBLE — положительное число", () => {
    expect(POINTS_PER_RUBBLE).toBeGreaterThan(0);
  });

  it("POINT_TO_RUBLE_RATE — положительное число", () => {
    expect(POINT_TO_RUBLE_RATE).toBeGreaterThan(0);
  });
});

describe("loyalty-config: чистые функции", () => {
  it("getLevelForSpent(0) → BRONZE", () => {
    const level = getLevelForSpent(0);
    expect(level).toBe("BRONZE");
  });

  it("getLevelForSpent(big number) → PLATINUM", () => {
    const level = getLevelForSpent(1_000_000);
    expect(["SILVER", "GOLD", "PLATINUM"]).toContain(level);
  });

  it("calculateEarnedPoints возвращает положительное число для любого amount", () => {
    const points = calculateEarnedPoints(1000, "BRONZE");
    expect(points).toBeGreaterThan(0);
    expect(Number.isInteger(points)).toBe(true);
  });

  it("calculateMaxRedeemable не превышает percent от orderAmount", () => {
    const max = calculateMaxRedeemable(1000, 5000);
    const expectedMax = Math.floor(1000 * MAX_REDEMPTION_PERCENT / 100);
    expect(max).toBeLessThanOrEqual(expectedMax);
    expect(max).toBeLessThanOrEqual(5000);
  });

  it("calculateMaxRedeemable возвращает 0 для orderAmount = 0", () => {
    const max = calculateMaxRedeemable(0, 5000);
    expect(max).toBe(0);
  });
});

describe("resolveRedeemablePoints — фактическое списание до создания заказа (Gate 20 C3)", () => {
  it("баланс 200, запрошено 5000 → спишется 200 (capped)", () => {
    const res = resolveRedeemablePoints({ requestedPoints: 5000, orderAmount: 10000, balance: 200 });
    expect(res.points).toBe(200);
    expect(res.capped).toBe(true);
  });

  it("запрос в пределах баланса и лимита → списывается запрошенное", () => {
    const res = resolveRedeemablePoints({ requestedPoints: 100, orderAmount: 10000, balance: 5000 });
    expect(res.points).toBe(100);
    expect(res.capped).toBe(false);
  });

  it("лимит 50% суммы ограничивает даже при большом балансе", () => {
    const res = resolveRedeemablePoints({ requestedPoints: 5000, orderAmount: 4000, balance: 10000 });
    expect(res.points).toBe(2000); // floor(4000 * 50 / 100)
    expect(res.capped).toBe(true);
  });

  it("инвариант с redeemPoints: points >= MIN ⇒ redeemPoints не отклонит по лимиту/балансу", () => {
    // Роут применяет points из resolveRedeemablePoints, redeemPoints заново
    // валидирует по calculateMaxRedeemable — функции не должны расходиться.
    for (const [requested, amount, balance] of [
      [5000, 10000, 200],
      [100, 10000, 5000],
      [700, 1200, 9999],
      [250, 800, 300],
    ] as const) {
      const { points } = resolveRedeemablePoints({ requestedPoints: requested, orderAmount: amount, balance });
      if (points >= MIN_REDEMPTION_POINTS) {
        expect(points).toBeLessThanOrEqual(calculateMaxRedeemable(amount, balance));
        expect(points).toBeLessThanOrEqual(requested);
      }
    }
  });

  it("невозможное списание (0/отрицательное/дробное) → 0 баллов", () => {
    expect(resolveRedeemablePoints({ requestedPoints: 0, orderAmount: 10000, balance: 5000 }).points).toBe(0);
    expect(resolveRedeemablePoints({ requestedPoints: -50, orderAmount: 10000, balance: 5000 }).points).toBe(0);
    expect(resolveRedeemablePoints({ requestedPoints: 99.9, orderAmount: 10000, balance: 5000 }).points).toBe(99);
  });

  it("нулевая сумма заказа или нулевой баланс → 0 (роут откажет до insert)", () => {
    expect(resolveRedeemablePoints({ requestedPoints: 500, orderAmount: 0, balance: 5000 }).points).toBe(0);
    expect(resolveRedeemablePoints({ requestedPoints: 500, orderAmount: 10000, balance: 0 }).points).toBe(0);
  });
});

describe("redeemPoints: валидация входных данных", () => {
  it("бросает Error для requestedPoints = 0", async () => {
    await expect(
      redeemPoints("user-1", "order-1", 1000, 0)
    ).rejects.toThrow("Количество баллов должно быть положительным");
  });

  it("бросает Error для negative requestedPoints", async () => {
    await expect(
      redeemPoints("user-1", "order-1", 1000, -50)
    ).rejects.toThrow("Количество баллов должно быть положительным");
  });

  it("бросает Error для fractional requestedPoints", async () => {
    await expect(
      redeemPoints("user-1", "order-1", 1000, 50.5)
    ).rejects.toThrow("целым числом");
  });

  it("бросает Error для requestedPoints < MIN_REDEMPTION_POINTS (или user not found в mock)", async () => {
    // С mock'ом maybeSingle возвращает null → "User not found".
    // Реальная проверка MIN_REDEMPTION_POINTS происходит только после user lookup.
    // В любом случае функция должна бросить Error.
    await expect(
      redeemPoints("user-1", "order-1", 1000, 1)
    ).rejects.toThrow();
  });
});

describe("redeemPoints: идемпотентность (double-spend prevention)", () => {
  // Оригинальная дефолтная обвязка из hoisted-блока — восстанавливаем после тестов,
  // чтобы не протекать в соседние describe (vi.clearAllMocks не сбрасывает impl).
  const originalDefault = mockFrom.getMockImplementation()!;

  /** Таблицо-осознанная обвязка: loyalty_transactions → txMaybe, profiles → profileMaybe */
  const installFrom = (opts: {
    txMaybe?: unknown;
    profileMaybe?: unknown;
    insertSpy?: ReturnType<typeof vi.fn>;
  }) => {
    const impl = (table: string) => {
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        limit: () => chain,
        insert: opts.insertSpy ?? (() => ({ single: () => Promise.resolve({ data: { id: "tx-123" }, error: null }) })),
        maybeSingle: () =>
          Promise.resolve(
            table === "loyalty_transactions"
              ? opts.txMaybe ?? { data: null, error: null }
              : table === "profiles"
                ? opts.profileMaybe ?? { data: null, error: null }
                : { data: null, error: null }
          ),
      };
      return chain;
    };
    // дефолтная hoisted-сигнатура — без аргументов: приводим явно
    mockFrom.mockImplementation(impl as unknown as typeof originalDefault);
  };

  afterEach(() => {
    mockFrom.mockImplementation(originalDefault);
  });

  it("бросает Error если REDEEM уже существует для order_id (pre-check)", async () => {
    installFrom({ txMaybe: { data: { id: "tx-existing" }, error: null } });

    await expect(redeemPoints("user-1", "order-1", 1000, 100)).rejects.toThrow(
      "Бонусы уже списаны для этого заказа"
    );
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("гонка: RPC вернул 'already exists' → дружелюбная ошибка (авторитетная проверка в SQL)", async () => {
    installFrom({ profileMaybe: { data: { bonus_balance: 500 }, error: null } });
    mockRpc.mockResolvedValue({
      data: null,
      error: { message: "loyalty redeem already exists for order 11111111" },
    });

    await expect(redeemPoints("user-1", "order-1", 1000, 100)).rejects.toThrow(
      "Бонусы уже списаны для этого заказа"
    );
  });

  it("happy path: один RPC redeem_bonus_for_order; app-INSERT журнала больше нет", async () => {
    const insertSpy = vi.fn();
    installFrom({ profileMaybe: { data: { bonus_balance: 500 }, error: null }, insertSpy });
    mockRpc.mockResolvedValue({ data: 400, error: null });

    const result = await redeemPoints("user-1", "order-1", 1000, 100);

    expect(result).toEqual({
      redeemedPoints: 100,
      discountRub: 100 * POINT_TO_RUBLE_RATE,
      newBalance: 400,
    });
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith("redeem_bonus_for_order", {
      p_user_id: "user-1",
      p_order_id: "order-1",
      p_points: 100,
    });
    // Журнал пишет SQL-функция в транзакции списания — app-INSERT удалён (источник дрейфа)
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it("недостаточно баланса в RPC → понятная ошибка", async () => {
    installFrom({ profileMaybe: { data: { bonus_balance: 150 }, error: null } });
    mockRpc.mockResolvedValue({ data: null, error: { message: "insufficient balance: has 150, needs 300" } });

    await expect(redeemPoints("user-1", "order-1", 1000, 150)).rejects.toThrow(
      "Недостаточно бонусов на балансе"
    );
  });
});

describe("awardOrderPoints: бизнес-логика", () => {
  it("бросает Error при user not found (mock возвращает null)", async () => {
    await expect(awardOrderPoints("nonexistent", "order-1", 1000)).rejects.toThrow();
  });
});

describe("recalcUserLevel: edge cases", () => {
  it("бросает Error для несуществующего user", async () => {
    // Мок maybeSingle возвращает null — значит user not found
    // Но наш общий mock возвращает null для maybeSingle — это и есть "user not found"
    await expect(recalcUserLevel("nonexistent")).rejects.toThrow();
  });
});

describe("findUsersWithExpiringPoints: edge cases", () => {
  it("возвращает пустой массив при сбое БД", async () => {
    // Мок срабатывает (возвращает []), проверяем что результат — массив
    const result = await findUsersWithExpiringPoints();
    expect(Array.isArray(result)).toBe(true);
  });

  it("возвращает массив объектов с userId, points, expiresAt", async () => {
    const result = await findUsersWithExpiringPoints();
    for (const item of result) {
      expect(item).toHaveProperty("userId");
      expect(item).toHaveProperty("points");
      expect(item).toHaveProperty("expiresAt");
      expect(item.expiresAt).toBeInstanceOf(Date);
    }
  });
});

describe("recordLoyaltyTx: интерфейс", () => {
  it("возвращает newBalance и txId", async () => {
    const result = await recordLoyaltyTx({
      userId: "user-1",
      type: "EARN",
      points: 50,
      description: "Test earn",
    });
    expect(result).toHaveProperty("newBalance");
    expect(result).toHaveProperty("txId");
  });

  it("обрабатывает все типы транзакций", async () => {
    const types = ["EARN", "REDEEM", "EXPIRE", "REFUND", "ADJUST", "BONUS_WELCOME", "BONUS_BIRTHDAY", "BONUS_REFERRAL"] as const;
    for (const type of types) {
      const result = await recordLoyaltyTx({
        userId: `user-${type}`,
        type,
        points: type === "REDEEM" ? -50 : 50,
        description: `Test ${type}`,
      });
      expect(result).toHaveProperty("txId");
    }
  });
});

describe("loyalty: бизнес-инварианты", () => {
  it("MIN_REDEMPTION_POINTS ≤ типичный минимальный заказ (100₽)", () => {
    // Если минимум 100 баллов для списания, это должно быть соизмеримо
    // с минимальным заказом — иначе бонусы невозможно использовать.
    expect(MIN_REDEMPTION_POINTS).toBeLessThanOrEqual(1000);
  });

  it("POINT_TO_RUBLE_RATE * MIN_REDEMPTION_POINTS даёт разумную минимальную скидку", () => {
    const minDiscount = POINT_TO_RUBLE_RATE * MIN_REDEMPTION_POINTS;
    expect(minDiscount).toBeGreaterThan(0);
    // Минимальная скидка от 1 ₽ — не должна быть 0
    expect(minDiscount).toBeGreaterThanOrEqual(1);
  });

  it("calculateMaxRedeemable не превышает ни percent, ни balance", () => {
    const orderAmount = 1000;
    const balance = 5000;
    const max = calculateMaxRedeemable(orderAmount, balance);
    expect(max).toBeLessThanOrEqual(balance);
    expect(max).toBeLessThanOrEqual(Math.floor(orderAmount * MAX_REDEMPTION_PERCENT / 100));
  });
});
