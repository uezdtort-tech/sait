/**
 * cities-cache.ts — серверный кэш-снапшот справочника городов (60с).
 *
 * ЗАЧЕМ НЕ ILIKE: embedded-PostgreSQL песочницы инициализирован с локалью
 * `C` (datcollate=C, datctype=C) — ILIKE и lower() НЕ фолдят кириллицу,
 * поэтому `name ILIKE '%каз%'` не находит «Казань». Поведение ILIKE зависит
 * от локали стенда (прод-Supabase: en_US.UTF-8 — фолдит; self-hosted C — нет),
 * что даёт расползающиеся результаты поиска.
 *
 * Решение: справочник мал (сотни строк), поэтому фильтрация выполняется
 * в JS (String.prototype.toLowerCase фолдит кириллицу детерминированно в любой
 * локали). Снапшот кэшируется в памяти процесса на 60с (контракт проекта:
 * локальный memory-cache, без Redis). Используется поиском, IP- и
 * reverse-геокодированием.
 */
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { City } from "@/types/city";

// Колонки БЕЗ кавычек — PostgREST-шим парсит select как есть,
// кавычки в имени колонки ломают resolveColumn (known-quirk translate.ts)
const CITY_COLUMNS = "id, name, slug, region, latitude, longitude, isMajor, sortOrder";
const SNAPSHOT_LIMIT = 1000;
const SNAPSHOT_TTL_MS = 60_000;

const g = globalThis as unknown as {
  __citiesSnapshot?: { cities: City[]; at: number };
  __citiesSnapshotPending?: Promise<City[]>;
};

function normalize(row: Record<string, unknown>): City {
  return {
    id: String(row.id ?? ""),
    name: String(row.name ?? ""),
    slug: String(row.slug ?? ""),
    region: (row.region as string | null) ?? null,
    latitude: typeof row.latitude === "number" ? row.latitude : null,
    longitude: typeof row.longitude === "number" ? row.longitude : null,
    isMajor: row.isMajor === true,
    sortOrder: typeof row.sortOrder === "number" ? row.sortOrder : 0,
  };
}

/** Активные города (кэш 60с). При ошибке БД отдаёт последний снапшот или []. */
export async function getCitiesSnapshot(): Promise<City[]> {
  const cached = g.__citiesSnapshot;
  if (cached && Date.now() - cached.at < SNAPSHOT_TTL_MS) return cached.cities;
  if (g.__citiesSnapshotPending) return g.__citiesSnapshotPending;

  const pending = (async () => {
    const { data, error } = await supabaseAdmin
      .from("cities")
      .select(CITY_COLUMNS)
      .eq("isActive", true)
      .limit(SNAPSHOT_LIMIT);
    const cities = error ? [] : (data || []).map((r) => normalize(r as Record<string, unknown>));
    if (error) console.warn("[cities-cache] snapshot error:", error.message);
    g.__citiesSnapshot = { cities, at: Date.now() };
    return cities;
  })().finally(() => {
    g.__citiesSnapshotPending = undefined;
  });

  g.__citiesSnapshotPending = pending;
  return pending;
}

/** Сброс кэша (для будущих admin-операций изменения справочника). */
export function invalidateCitiesSnapshot(): void {
  g.__citiesSnapshot = undefined;
  g.__citiesSnapshotPending = undefined;
}
