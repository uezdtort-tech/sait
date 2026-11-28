/**
 * GET /api/cities/major — крупные города для быстрого доступа (ТЗ §2.3, §4.2).
 *
 * Возвращает isMajor=true, isActive=true, отсортированные по sortOrder
 * (порядок населённости), с числом верифицированных кондитеров, обслуживающих
 * город (город кондитера ИЛИ его deliveryCities) — показывается в селекторе.
 *
 * Кэш: локальная память, 60 секунд (контракт проекта: без Redis, локальный
 * кэш). Список городов меняется редко, счётчики кондитеров допускают минту.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { enforceRateLimit, getClientIP } from "@/lib/rate-limit";
import { CityRef, FALLBACK_CITY, normalizeCityRow } from "@/lib/cities";

export const runtime = "nodejs";

const MAJOR_LIMIT = 40;
const CONFECTIONER_POOL = 500;
const CACHE_TTL_MS = 60_000;

interface MajorCity extends CityRef {
  confectionersCount: number;
}

interface CacheEntry {
  cities: MajorCity[];
  at: number;
  fallback: boolean;
}

let cache: CacheEntry | null = null;

const CITY_COLUMNS = 'id, name, slug, region, latitude, longitude, "isMajor"';

/** Кондитер обслуживает город: city === name или location.deliveryCities включает name. */
function servesCity(city: string, location: unknown): boolean {
  if (!city) return false;
  const loc = location as { deliveryCities?: string[] } | null;
  return Array.isArray(loc?.deliveryCities)
    ? loc.deliveryCities.some((c) => typeof c === "string" && c.toLowerCase() === city.toLowerCase())
    : false;
}

async function loadMajorCities(): Promise<CacheEntry> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache;

  try {
    const { data: rows, error } = await supabaseAdmin
      .from("cities")
      .select(CITY_COLUMNS)
      .eq("isActive", true)
      .eq("isMajor", true)
      .order("sortOrder", { ascending: true })
      .limit(MAJOR_LIMIT);

    if (error) throw new Error(error.message);

    const cities = (rows || []).map(normalizeCityRow);

    // Счётчики кондитеров: только верифицированные (public.confectioners)
    const { data: confRows } = await supabaseAdmin
      .from("confectioners")
      .select("city, location")
      .eq("verified", true)
      .eq("verificationStatus", "approved")
      .limit(CONFECTIONER_POOL);

    const confs = confRows || [];
    const withCounts: MajorCity[] = cities.map((c) => ({
      ...c,
      confectionersCount: confs.filter(
        (k: { city?: string; location?: unknown }) =>
          (k.city || "").toLowerCase() === c.name.toLowerCase() || servesCity(c.name, k.location)
      ).length,
    }));

    cache = { cities: withCounts, at: Date.now(), fallback: false };
    return cache;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[cities/major] degraded (fallback Москва):", message);
    // Fail-soft: селектор должен открываться даже при деградации БД
    return {
      cities: [{ ...FALLBACK_CITY, confectionersCount: 0 }],
      at: Date.now(),
      fallback: true,
    };
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const ip = getClientIP(request);
  const blocked = await enforceRateLimit(request, `cities-major:${ip}`, 30, 60_000);
  if (blocked) return blocked as NextResponse;

  const entry = await loadMajorCities();
  return NextResponse.json(
    { cities: entry.cities, fallback: entry.fallback },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } }
  );
}
