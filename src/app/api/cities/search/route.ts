/**
 * GET /api/cities/search?q=каз&page=1&limit=10 — поиск городов (контракт v1.0).
 *
 * Ответ: ApiResponse<City[]> + meta: CitiesSearchMeta
 *   { data: City[], meta: { page, limit, total, totalPages, hasNextPage,
 *     hasPrevPage, query } }
 *
 * Ошибки:
 *   400 BAD_REQUEST  — пустой q / невалидная пагинация (Zod)
 *   429 RATE_LIMITED — превышен лимит 60 запросов/мин с IP
 *
 * Логика поиска (ТЗ §3.5) — фильтрация в JS по кэш-снапшоту (60с):
 *   1. Подстрока без учёта регистра: name ИЛИ slug (JS toLowerCase —
 *      корректно фолдит кириллицу в ЛЮБОЙ локали PG; ILIKE в embedded-PG с
 *      локалью `C` кириллицу не фолдит — см. cities-cache.ts).
 *   2. Транслит: латиница → кириллица («kazan» → «казан…»).
 *   3. Опечатки: если подстрок нет — fuzzy по Левенштейну (порог 2/3).
 *   4. Сортировка: крупные (isMajor) сначала, затем sortOrder, имя.
 *
 * Производительность: справочник ~сотни строк; JS-фильтр < 1мс, снапшот
 * кэшируется 60с. Ответ целиком < 150–200 мс (контракт владельца).
 */
import { NextRequest, NextResponse } from "next/server";
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import { citiesSearchParamsSchema, createPaginationMeta } from "@/lib/validations/city";
import { getCitiesSnapshot } from "@/lib/cities-cache";
import type { CitiesSearchResponse, City } from "@/types/city";
import {
  hasLatin,
  levenshtein,
  resolveCityAbbrev,
  sanitizeCityQuery,
  translitToCyrillic,
} from "@/lib/cities";

export const runtime = "nodejs";

const SEARCH_HARD_LIMIT = 30; // контракт: limit max 30

function rank(a: City, b: City): number {
  const majorDiff = Number(b.isMajor) - Number(a.isMajor);
  if (majorDiff !== 0) return majorDiff;
  return a.name.localeCompare(b.name, "ru");
}

function apiError(status: number, code: string, message: string, headers?: Record<string, string>): NextResponse {
  return NextResponse.json({ data: null, error: { code, message } }, { status, headers });
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const ip = getClientIP(request);

  // Rate limit: 60/мин с IP (контракт владельца §5)
  const rl = await rateLimit({ key: `cities-search:${ip}`, limit: 60, windowMs: 60_000 });
  if (!rl.success) {
    return apiError(429, "RATE_LIMITED", `Превышен лимит 60 запросов/мин. Повторите через ${rl.retryAfterSec} с.`, {
      "Retry-After": String(rl.retryAfterSec),
      "X-RateLimit-Remaining": "0",
    });
  }

  // Валидация параметров (Zod, контракт)
  const { searchParams } = new URL(request.url);
  const parsed = citiesSearchParamsSchema.safeParse({
    q: searchParams.get("q") ?? "",
    page: searchParams.get("page") ?? undefined,
    limit: searchParams.get("limit") ?? undefined,
  });
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message || "Невалидные параметры запроса";
    return apiError(400, "BAD_REQUEST", message);
  }

  const q = sanitizeCityQuery(parsed.data.q).slice(0, 100);
  const page = parsed.data.page;
  const limit = Math.min(parsed.data.limit, SEARCH_HARD_LIMIT);
  const from = (page - 1) * limit;

  if (q.length === 0) {
    return apiError(400, "BAD_REQUEST", "Query is required");
  }

  try {
    const snapshot = await getCitiesSnapshot();
    const ql = q.toLowerCase();
    const qTranslit = hasLatin(q) ? translitToCyrillic(q).toLowerCase() : null;
    const maxDist = ql.length <= 5 ? 2 : 3;

    let matched: City[] = [];

    // 1a. Общепринятые сокращения — приоритет ВЫШЕ подстроки: иначе «мск»
    //     поймаёт «Омск»/«Томск» (подстрока «мск» внутри), а пользователь
    //     ожидает Москву. «спб»/«spb»/«нск»/«екб»/«питер»… → явный словарь.
    {
      const target = resolveCityAbbrev(q);
      if (target) {
        const aliased = snapshot.filter((c) => {
          const n = c.name.toLowerCase();
          return n === target || n.startsWith(target);
        });
        if (aliased.length > 0) matched = aliased;
      }
    }

    // 1b. Подстрока (регистронезависимо, JS-фолдинг — любой locale PG)
    if (matched.length === 0) {
      matched = snapshot.filter((c) => {
        const name = c.name.toLowerCase();
        const slug = c.slug.toLowerCase();
        if (name.includes(ql) || slug.includes(ql)) return true;
        // Прямой поиск латиницей по slug уже покрыт выше; кириллическую
        // транслитерацию ищем только если запрос латинский (см. 1c)
        return false;
      });
    }

    // 1c. Транслит: если латинский запрос не дал прямых совпадений — ищем
    //     транслитерацию («kazan» → «казан…»)
    if (matched.length === 0 && qTranslit !== null) {
      matched = snapshot.filter((c) => c.name.toLowerCase().includes(qTranslit));
    }

    // 2. Опечатки: fuzzy-фолбэк по Левенштейну (если подстрок нет)
    if (matched.length === 0) {
      matched = snapshot
        .map((c) => ({
          city: c,
          dist: Math.min(
            levenshtein(ql, c.name.toLowerCase(), maxDist),
            levenshtein(ql, c.slug.toLowerCase(), maxDist)
          ),
        }))
        .filter((s) => s.dist <= maxDist)
        .sort((a, b) => a.dist - b.dist || rank(a.city, b.city))
        .slice(0, SEARCH_HARD_LIMIT)
        .map((s) => s.city);
    } else {
      matched = matched.sort(rank);
    }

    // 3. Пагинация в JS (список мал; total честный по всему результату)
    const total = matched.length;
    const cities = matched.slice(from, from + limit);

    const response: CitiesSearchResponse = {
      data: cities,
      meta: { ...createPaginationMeta(total, page, limit), query: q },
    };
    return NextResponse.json(response, {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[cities/search] exception:", message);
    return apiError(500, "INTERNAL", "Внутренняя ошибка");
  }
}
