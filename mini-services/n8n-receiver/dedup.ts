/**
 * mini-services/n8n-receiver/dedup.ts
 *
 * Дедупликация входящих n8n-событий по eventId (Gate 20 G10.10).
 *
 * Контракт эмиттера (src/lib/n8n.ts): каждое событие несёт стабильный
 * eventId (UUID) — в теле {eventId} и заголовке X-Event-Id. Повторная
 * доставка того же eventId в окно TTL (ретрай n8n / двойной вызов
 * webhook'а / replay) — дубликат: приёмник не обрабатывает его повторно.
 *
 * Хранилище — in-memory Map eventId → firstSeen(ts):
 *   • TTL 1 час (прослушанное ранее и просроченное забывается);
 *   • ёмкость: больше maxKeys ключей — вытесняются старейшие
 *     (защита памяти при шторме событий).
 *
 * Чистая функция без Bun-специфики: тестируется vitest
 * (tests/n8n-receiver-dedup.test.ts), в index.ts хранилище живёт
 * в памяти процесса приёмника.
 */

export interface DedupOptions {
  /** Окно дедупликации, мс (по умолчанию 1 час). */
  ttlMs?: number;
  /** Максимальный размер store; при превышении вытесняются старейшие. */
  maxKeys?: number;
  /** Инъекция часов (для тестов); по умолчанию Date.now(). */
  now?: number;
}

export interface DedupResult {
  /** true — событие уже обрабатывалось в окне TTL, повтор не нужен. */
  duplicate: boolean;
  /** Размер store после операции. */
  size: number;
  /** Сколько ключей вытеснено (TTL/ёмкость) в этом вызове. */
  evicted: number;
}

export const DEFAULT_TTL_MS = 60 * 60 * 1000; // 1 час
export const DEFAULT_MAX_KEYS = 10_000;

/**
 * Проверить eventId и записать его в store, если он новый.
 * Мутирует переданный Map (единое хранилище на процесс приёмника).
 */
export function checkAndRecord(
  store: Map<string, number>,
  eventId: string | null | undefined,
  options: DedupOptions = {}
): DedupResult {
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  const maxKeys = options.maxKeys ?? DEFAULT_MAX_KEYS;
  const now = options.now ?? Date.now();
  let evicted = 0;

  // Без eventId дедуплицировать нечего — событие обрабатываем как новое.
  if (!eventId) {
    return { duplicate: false, size: store.size, evicted };
  }

  // 1. TTL: просроченные ключи забываются.
  for (const [key, ts] of store) {
    if (now - ts >= ttlMs) {
      store.delete(key);
      evicted++;
    }
  }

  // 2. Дубликат: eventId уже видели в окне TTL.
  //    Время первого визита НЕ обновляем — TTL считается от первой доставки.
  if (store.has(eventId)) {
    return { duplicate: true, size: store.size, evicted };
  }

  // 3. Ёмкость: вытесняем старейшие по firstSeen, освобождая место под новый.
  if (maxKeys > 0 && store.size >= maxKeys) {
    const overflow = store.size - maxKeys + 1;
    const oldest = [...store.entries()].sort((a, b) => a[1] - b[1]).slice(0, overflow);
    for (const [key] of oldest) {
      store.delete(key);
      evicted++;
    }
  }

  store.set(eventId, now);
  return { duplicate: false, size: store.size, evicted };
}
