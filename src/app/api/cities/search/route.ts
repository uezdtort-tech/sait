/**
 * GET /api/cities/search?q=каз — поиск городов с автодополнением (ТЗ §3.5).
 *
 * Логика:
 *   1. q >= 2 символов (иначе пустой результат — мгновенный отклик).
 *   2. Основной запрос: ILIKE по name/slug (prefix/подстрока).
 *   3. Транслит: латиница → кириллица, второй ILIKE («kazan» → «казан…»).
 *   4. Опечатки: если точных совпадений нет — fuzzy-фолбэк по Левенштейну
 *      (порог 2 для q<=5 символов, иначе 3) по активным городам.
 *   5. Сортировка: крупные сначала (isMajor desc, sortOrder asc), затем по имени.
 *
 * Только активные города (isActive=true). Лимит 10.
 * Rate limit: 60 запросов/мин с IP (подбор автодополнения — частые запросы).
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { enforceRateLimit, getClientIP } from "@/lib/rate-limit";
import {
  CityRef,
  FALLBACK_CITY,
  escapeIlike,
  hasLatin,
  levenshtein,
  normalizeCityRow,
  sanitizeCityQuery,
  translitToCyrillic,
} from "@/lib/cities";

export const runtime = "nodejs";

const SEARCH_LIMIT = 10;
const FUZZY_POOL_LIMIT = 600; // активных городов в справочнике заведомо меньше

const CITY_COLUMNS = 'id, name, slug, region, latitude, longitude, "isMajor"';

function sortByMajorThenName(a: CityRef, b: CityRef): number {
  const majorDiff = Number(b.isMajor === true) - Number(a.isMajor === true);
  if (majorDiff !== 0) return majorDiff;
  return a.name.localeCompare(b.name, "ru");
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const ip = getClientIP(request);
    const blocked = await enforceRateLimit(request, `cities-search:${ip}`, 60, 60_000);
    if (blocked) return blocked as NextResponse;

    const { searchParams } = new URL(request.url);
    const raw = searchParams.get("q") || "";
    const q = sanitizeCityQuery(raw).slice(0, 64);

    if (q.length < 2) {
      return NextResponse.json({ cities: [], query: q });
    }

    const like = `%${escapeIlike(q.toLowerCase())}%`;

    // 2. Основной ILIKE-запрос (name ИЛИ slug)
    const { data: direct, error: directError } = await supabaseAdmin
      .from("cities")
      .select(CITY_COLUMNS)
      .eq("isActive", true)
      .or(`name.ilike.${like},slug.ilike.${like}`)
      .order("isMajor", { ascending: false })
      .order("sortOrder", { ascending: true })
      .order("name", { ascending: true })
      .limit(SEARCH_LIMIT);

    if (directError) {
      console.warn("[cities/search] query error:", directError.message);
      // Fail-soft (контракт витрины): отдаём фолбэк-город вместо 500,
      // чтобы селектор оставался работоспособным при деградации БД.
      return NextResponse.json({ cities: [FALLBACK_CITY], query: q, fallback: true });
    }

    let cities: CityRef[] = (direct || []).map(normalizeCityRow);

    // 3. Транслит: латинский запрос мог не совпасть с кириллическим name
    if (cities.length === 0 && hasLatin(q)) {
      const cyr = translitToCyrillic(q);
      if (cyr && cyr !== q.toLowerCase()) {
        const cyrLike = `%${escapeIlike(cyr)}%`;
        const { data: translitRows } = await supabaseAdmin
          .from("cities")
          .select(CITY_COLUMNS)
          .eq("isActive", true)
          .ilike("name", cyrLike)
          .order("isMajor", { ascending: false })
          .order("sortOrder", { ascending: true })
          .order("name", { ascending: true })
          .limit(SEARCH_LIMIT);
        cities = (translitRows || []).map(normalizeCityRow);
      }
    }

    // 4. Опечатки: fuzzy-фолбэк по Левенштейну среди активных городов
    if (cities.length === 0) {
      const { data: pool } = await supabaseAdmin
        .from("cities")
        .select(CITY_COLUMNS)
        .eq("isActive", true)
        .limit(FUZZY_POOL_LIMIT);

      const rows = (pool || []).map(normalizeCityRow);
      const ql = q.toLowerCase();
      const maxDist = ql.length <= 5 ? 2 : 3;
      const scored = rows
        .map((c) => ({
          city: c,
          dist: Math.min(
            levenshtein(ql, c.name.toLowerCase(), maxDist),
            levenshtein(ql, c.slug.toLowerCase(), maxDist)
          ),
        }))
        .filter((s) => s.dist <= maxDist)
        .sort((a, b) => a.dist - b.dist || sortByMajorThenName(a.city, b.city))
        .slice(0, SEARCH_LIMIT);
      cities = scored.map((s) => s.city);
    }

    return NextResponse.json(
      { cities, query: q },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[cities/search] exception:", message);
    return NextResponse.json(
      { cities: [FALLBACK_CITY], fallback: true, error: "Внутренняя ошибка", detail: message },
      { status: 500 }
    );
  }
}
