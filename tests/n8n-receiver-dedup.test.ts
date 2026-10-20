/**
 * Тесты дедупликации n8n-receiver (Gate 20 G10.10).
 *
 * Чистая функция checkAndRecord (mini-services/n8n-receiver/dedup.ts):
 *   • Map eventId → firstSeen, TTL 1 час, лимит размера с вытеснением старейших;
 *   • повтор eventId в окне TTL → duplicate (приёмник отвечает 200 {deduplicated:true});
 *   • без eventId дедупликация невозможна — событие считается новым.
 *
 * @vitest-environment node
 */
import { describe, it, expect } from "vitest";

import { checkAndRecord, DEFAULT_TTL_MS, DEFAULT_MAX_KEYS } from "../mini-services/n8n-receiver/dedup";

const T0 = 1_700_000_000_000;

describe("n8n-receiver dedup: checkAndRecord (G10.10)", () => {
  it("первая доставка — не дубликат; повтор того же eventId в окне TTL — дубликат", () => {
    const store = new Map<string, number>();

    const first = checkAndRecord(store, "evt-1", { now: T0 });
    expect(first.duplicate).toBe(false);
    expect(first.size).toBe(1);

    const second = checkAndRecord(store, "evt-1", { now: T0 + 1000 });
    expect(second.duplicate).toBe(true);
    expect(second.size).toBe(1); // нового ключа не добавлено

    const other = checkAndRecord(store, "evt-2", { now: T0 + 2000 });
    expect(other.duplicate).toBe(false);
    expect(other.size).toBe(2);
  });

  it("после TTL ключ забывается — повторная доставка обрабатывается как новая", () => {
    const store = new Map<string, number>();
    checkAndRecord(store, "evt-1", { now: T0 });

    // ttl-1ms — ещё дубликат
    expect(checkAndRecord(store, "evt-1", { now: T0 + DEFAULT_TTL_MS - 1 }).duplicate).toBe(true);
    // ttl — просрочен, обрабатываем заново
    const afterTtl = checkAndRecord(store, "evt-1", { now: T0 + DEFAULT_TTL_MS });
    expect(afterTtl.duplicate).toBe(false);
    expect(afterTtl.size).toBe(1);
  });

  it("TTL считается от ПЕРВОЙ доставки, повтор её не продлевает", () => {
    const store = new Map<string, number>();
    checkAndRecord(store, "evt-1", { now: T0 });

    // Ретраи на протяжении всего окна не продлевают запись
    for (let t = 1000; t < DEFAULT_TTL_MS; t += 1000) {
      expect(checkAndRecord(store, "evt-1", { now: T0 + t }).duplicate).toBe(true);
    }
    expect(checkAndRecord(store, "evt-1", { now: T0 + DEFAULT_TTL_MS }).duplicate).toBe(false);
  });

  it("без eventId дедупликация невозможна — событие считается новым, store не растёт", () => {
    const store = new Map<string, number>();
    checkAndRecord(store, "evt-1", { now: T0 });

    for (const missing of [null, undefined, ""]) {
      const res = checkAndRecord(store, missing, { now: T0 + 1 });
      expect(res.duplicate).toBe(false);
    }
    expect(store.size).toBe(1);
  });

  it("превышение maxKeys вытесняет старейшие ключи, вытесненный eventId обрабатывается заново", () => {
    const store = new Map<string, number>();
    const opts = { maxKeys: 3, now: T0 };

    checkAndRecord(store, "evt-1", opts);
    checkAndRecord(store, "evt-2", { ...opts, now: T0 + 1 });
    checkAndRecord(store, "evt-3", { ...opts, now: T0 + 2 });

    const res = checkAndRecord(store, "evt-4", { ...opts, now: T0 + 3 });
    expect(res.duplicate).toBe(false);
    expect(res.size).toBe(3);
    expect(res.evicted).toBe(1);
    expect([...store.keys()]).toEqual(["evt-2", "evt-3", "evt-4"]); // evt-1 вытеснен

    // Вытесненный снова приходит — не дубликат
    expect(checkAndRecord(store, "evt-1", { ...opts, now: T0 + 4 }).duplicate).toBe(false);
  });

  it("умолчания: TTL 1 час, лимит 10000 ключей", () => {
    expect(DEFAULT_TTL_MS).toBe(60 * 60 * 1000);
    expect(DEFAULT_MAX_KEYS).toBe(10_000);
  });
});
