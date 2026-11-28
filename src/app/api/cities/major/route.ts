/**
 * GET /api/cities/major?page=1&limit=20 — крупные города (контракт v1.0).
 *
 * Ответ: PaginatedResponse<City>
 *   { data: City[], meta: { page, limit, total, totalPages, hasNextPage,
 *     hasPrevPage } }
 *
 * Аддитивное поле confectionersCount на каждом городе (CityWithCount) —
 * число верифицированных кондитеров, обслуживающих город (city ИЛИ
 * location.deliveryCities); показывается в селекторе. Строгие потребители
 * контракта игнорируют лишнее поле — обратная совместимость не нарушается.
 *
 * Сортировка: sortOrder (порядок населённости), затем название.
 * Кэш: локальная память 60с (контракт проекта — без Redis) + CDN 5 мин.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import { majorCitiesParamsSchema, createPaginationMeta } from "@/lib/validations/city";
import { getCitiesSnapshot } from "@/lib/cities-cache";
import type { CityWithCount, MajorCitiesResponse } from "@/types/city";

export const runtime = "nodejs";

const MAJOR_POOL_LIMIT = 40; // isMajor-городов в справочнике
const CONFECTIONER_POOL = 500;
const CACHE_TTL_MS = 60_000;

interface CacheEntry {
  cities: CityWithCount[];
  at: number;
}

let cache: CacheEntry | null = null;

/** Кондитер обслуживает город: city === name или location.deliveryCities включает name. */
function servesCity(city: string, location: unknown): boolean {
  if (!city) return false;
  const loc = location as { deliveryCities?: string[] } | null;
  return Array.isArray(loc?.deliveryCities)
    ? loc.deliveryCities.some((c) => typeof c === "string" && c.toLowerCase() === city.toLowerCase())
    : false;
}

function apiError(status: number, code: string, message: string, headers?: Record<string, string>): NextResponse {
  return NextResponse.json({ data: null, error: { code, message } }, { status, headers });
}

async function loadMajorCities(): Promise<CacheEntry> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache;

  // Крупные города — из общего кэш-снапшота (сортировка sortOrder = порядок
  // населённости, затем имя; ТЗ контракта)
  const cities = (await getCitiesSnapshot())
    .filter((c) => c.isMajor)
    .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || a.name.localeCompare(b.name, "ru"))
    .slice(0, MAJOR_POOL_LIMIT)
    .map((c) => ({ ...c, confectionersCount: 0 }));

  // Счётчики кондитеров: только верифицированные (публичная витрина)
  const { data: confRows } = await supabaseAdmin
    .from("confectioners")
    .select("city, location")
    .eq("verified", true)
    .eq("verificationStatus", "approved")
    .limit(CONFECTIONER_POOL);

  const confs = confRows || [];
  const withCounts = cities.map((c) => ({
    ...c,
    confectionersCount: confs.filter(
      (k: { city?: string; location?: unknown }) =>
        (k.city || "").toLowerCase() === c.name.toLowerCase() || servesCity(c.name, k.location)
    ).length,
  }));

  cache = { cities: withCounts, at: Date.now() };
  return cache;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const ip = getClientIP(request);
  const rl = await rateLimit({ key: `cities-major:${ip}`, limit: 60, windowMs: 60_000 });
  if (!rl.success) {
    return apiError(429, "RATE_LIMITED", `Превышен лимит 60 запросов/мин. Повторите через ${rl.retryAfterSec} с.`, {
      "Retry-After": String(rl.retryAfterSec),
      "X-RateLimit-Remaining": "0",
    });
  }

  const { searchParams } = new URL(request.url);
  const parsed = majorCitiesParamsSchema.safeParse({
    page: searchParams.get("page") ?? undefined,
    limit: searchParams.get("limit") ?? undefined,
  });
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message || "Невалидные параметры пагинации";
    return apiError(400, "BAD_REQUEST", message);
  }
  const { page, limit } = parsed.data;

  try {
    const entry = await loadMajorCities();
    const from = (page - 1) * limit;
    const cities = entry.cities.slice(from, from + limit);

    const response: MajorCitiesResponse = {
      data: cities,
      meta: createPaginationMeta(entry.cities.length, page, limit),
    };
    return NextResponse.json(response, {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[cities/major] degraded:", message);
    // Fail-soft: пустой список — селектор откроется без крупных городов
    return NextResponse.json({
      data: [],
      meta: createPaginationMeta(0, page, limit),
    });
  }
}
