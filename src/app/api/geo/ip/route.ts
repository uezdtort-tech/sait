/**
 * GET /api/geo/ip — определение города по IP (контракт v1.0, ТЗ §3.2 п.3).
 *
 * Ответ: ApiResponse<GeoIpData>
 *   успех:  { data: { city, source: 'ip', confidence: 'high'|'medium'|'low' } }
 *   неудача:{ data: { city: null, source: 'ip', confidence: 'none',
 *                     fallback: { id, name, slug } } }
 *
 * confidence:
 *   high   — город геосервиса найден в справочнике exact-совпадением;
 *   medium — найден fuzzy (транслит/вариант написания);
 *   low    — справочник не содержит город, предложен фолбэк-город;
 *   none   — определить не удалось (приватный IP, сервис недоступен).
 *
 * Логика:
 *   1. IP — из доверенных заголовков прокси (см. getClientIP: x-real-ip →
 *      cf-connecting-ip → хвост X-Forwarded-For с TRUSTED_PROXY_HOPS).
 *   2. Приватный/loopback IP (sandbox/локально) — внешний сервис не зовём.
 *   3. Публичный IP → ip-api.com (без ключа, lang=ru), таймаут 3с. Наружу
 *      уходит только IP (неизбежно для IP-геолокации); координаты пользователя
 *      не покидают сервер.
 *   4. Город из ответа сопоставляется со справочником cities.
 *
 * Параметр ?ip=1.2.3.4 — отладочный override (только публичные адреса).
 * Rate limit: 60/мин (контракт владельца: search + geo/* единый лимит).
 * Всегда HTTP 200 (fail-soft), кроме 429 — селектор не должен ломаться
 * от недоступности геосервиса.
 */
import { NextRequest, NextResponse } from "next/server";
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import { getCitiesSnapshot } from "@/lib/cities-cache";
import type { City, GeoIpResponse } from "@/types/city";
import { isPrivateIp, levenshtein } from "@/lib/cities";

export const runtime = "nodejs";

const EXTERNAL_TIMEOUT_MS = 3_000;

function apiError(status: number, code: string, message: string, headers?: Record<string, string>): NextResponse {
  return NextResponse.json({ data: null, error: { code, message } }, { status, headers });
}

/**
 * Поиск города в справочнике по названию: exact (без учёта регистра, JS-фолдинг
 * — локаль PG не влияет) → fuzzy по Левенштейну («Moscow» → «Москва» и т.п.).
 */
async function resolveCityByName(name: string): Promise<{ city: City | null; fuzzy: boolean }> {
  const clean = name.trim().toLowerCase();
  if (!clean) return { city: null, fuzzy: false };

  const snapshot = await getCitiesSnapshot();
  const exact = snapshot.find((c) => c.name.toLowerCase() === clean);
  if (exact) return { city: exact, fuzzy: false };

  let best: { city: City; dist: number } | null = null;
  for (const c of snapshot) {
    const dist = levenshtein(clean, c.name.toLowerCase(), 3);
    if (dist <= 3 && (!best || dist < best.dist)) best = { city: c, dist };
  }
  return { city: best?.city ?? null, fuzzy: best !== null };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const ip = getClientIP(request);
  const rl = await rateLimit({ key: `geo-ip:${ip}`, limit: 60, windowMs: 60_000 });
  if (!rl.success) {
    return apiError(429, "RATE_LIMITED", `Превышен лимит 60 запросов/мин. Повторите через ${rl.retryAfterSec} с.`, {
      "Retry-After": String(rl.retryAfterSec),
      "X-RateLimit-Remaining": "0",
    });
  }

  // Отладочный override (?ip=8.8.8.8) — только для публичных адресов
  const { searchParams } = new URL(request.url);
  const override = (searchParams.get("ip") || "").trim();
  const effectiveIp =
    override && /^(\d{1,3}\.){3}\d{1,3}$/.test(override) && !isPrivateIp(override)
      ? override
      : ip;

  const fallbackPick = { id: "city_moscow", name: "Москва", slug: "moskva" };

  // Приватный/loopback — определить невозможно (контракт: city: null + fallback)
  if (isPrivateIp(effectiveIp)) {
    const response: GeoIpResponse = {
      data: { city: null, source: "ip", confidence: "none", fallback: fallbackPick },
    };
    return NextResponse.json(response);
  }

  try {
    const resp = await fetch(
      `http://ip-api.com/json/${encodeURIComponent(effectiveIp)}?lang=ru&fields=status,city,regionName,lat,lon`,
      { signal: AbortSignal.timeout(EXTERNAL_TIMEOUT_MS), cache: "no-store" }
    );
    if (resp.ok) {
      const data = (await resp.json()) as {
        status?: string;
        city?: string;
        regionName?: string;
        lat?: number;
        lon?: number;
      };
      if (data.status === "success" && data.city) {
        const { city, fuzzy } = await resolveCityByName(data.city);
        if (city) {
          const response: GeoIpResponse = {
            data: { city, source: "ip", confidence: fuzzy ? "medium" : "high" },
          };
          return NextResponse.json(response);
        }
        // Город геосервиса отсутствует в справочнике (ТЗ §5) —
        // city: null + fallback-город, confidence 'none'.
        const response: GeoIpResponse = {
          data: { city: null, source: "ip", confidence: "none", fallback: fallbackPick },
          meta: { detectedName: data.city, detectedRegion: data.regionName ?? null },
        };
        return NextResponse.json(response);
      }
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[geo/ip] external geolocation failed:", message);
  }

  const response: GeoIpResponse = {
    data: { city: null, source: "ip", confidence: "none", fallback: fallbackPick },
  };
  return NextResponse.json(response);
}
