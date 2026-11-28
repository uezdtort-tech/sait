/**
 * GET /api/geo/ip — определение города по IP (ТЗ §3.2, приоритет 3).
 *
 * Вызывается клиентом, когда Geolocation API недоступен или пользователь
 * отказал в геолокации.
 *
 * Логика:
 *   1. IP клиента — из доверенных заголовков прокси (x-real-ip → cf-connecting-ip
 *      → хвост X-Forwarded-For с учётом TRUSTED_PROXY_HOPS), см. getClientIP().
 *   2. Приватный/loopback IP (локальная разработка, sandbox) — внешний сервис
 *      не вызывается, сразу fallback (Москва).
 *   3. Публичный IP → ip-api.com (бесплатный, без ключа, lang=ru), таймаут 3с.
 *      Внешний вызов — единственный в проекте geo-роут; координаты ПОЛЬЗОВАТЕЛЯ
 *      наружу не уходят (только IP, что уже неизбежно для IP-геолокации).
 *   4. Название города из ответа сопоставляется со справочником cities
 *      (exact ILIKE → fuzzy по Левенштейну). Не нашли — fallback.
 *
 * Параметр ?ip=1.2.3.4 — отладочный override (только публичные IP; для тестов
 * владельцем/на стенде). Rate limit: 20/мин (внешний вызов дорогой).
 *
 * Ответ: { city, source: 'ip'|'fallback', approximate } — всегда 200
 * (fail-soft: селектор не должен падать из-за недоступности геосервиса).
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { enforceRateLimit, getClientIP } from "@/lib/rate-limit";
import {
  CityRef,
  FALLBACK_CITY,
  escapeIlike,
  isPrivateIp,
  levenshtein,
  normalizeCityRow,
} from "@/lib/cities";

export const runtime = "nodejs";

const CITY_COLUMNS = 'id, name, slug, region, latitude, longitude, "isMajor"';
const EXTERNAL_TIMEOUT_MS = 3_000;

/** Поиск города в справочнике по названию: exact → fuzzy. */
async function resolveCityByName(name: string): Promise<CityRef | null> {
  const clean = name.trim();
  if (!clean) return null;

  const { data: exact } = await supabaseAdmin
    .from("cities")
    .select(CITY_COLUMNS)
    .eq("isActive", true)
    .ilike("name", escapeIlike(clean))
    .limit(1);
  const exactRow = (exact || [])[0];
  if (exactRow) return normalizeCityRow(exactRow);

  // Fuzzy: «Москва» → «Moscow», «Казань» → «Kazan» и т.п.
  const { data: pool } = await supabaseAdmin
    .from("cities")
    .select(CITY_COLUMNS)
    .eq("isActive", true)
    .limit(600);
  const rows = (pool || []).map(normalizeCityRow);
  const nl = clean.toLowerCase();
  let best: { city: CityRef; dist: number } | null = null;
  for (const c of rows) {
    const dist = levenshtein(nl, c.name.toLowerCase(), 3);
    if (dist <= 3 && (!best || dist < best.dist)) best = { city: c, dist };
  }
  return best?.city ?? null;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const ip = getClientIP(request);
  const blocked = await enforceRateLimit(request, `geo-ip:${ip}`, 20, 60_000);
  if (blocked) return blocked as NextResponse;

  // Отладочный override (?ip=8.8.8.8) — только для публичных адресов
  const { searchParams } = new URL(request.url);
  const override = (searchParams.get("ip") || "").trim();
  const effectiveIp =
    override && /^(\d{1,3}\.){3}\d{1,3}$/.test(override) && !isPrivateIp(override)
      ? override
      : ip;

  // 2. Приватный/loopback — сразу fallback, внешний сервис не зовём
  if (isPrivateIp(effectiveIp)) {
    return NextResponse.json({
      city: FALLBACK_CITY,
      source: "fallback",
      approximate: true,
      reason: "local-network",
    });
  }

  // 3. Внешняя IP-геолокация (без ключа, lang=ru, 3с таймаут)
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
        const city = await resolveCityByName(data.city);
        if (city) {
          return NextResponse.json({ city, source: "ip", approximate: false });
        }
        // Город геосервиса отсутствует в справочнике (ТЗ §5) — ближайший
        // крупный (fallback) с пометкой approximate.
        return NextResponse.json({
          city: { ...FALLBACK_CITY, region: data.regionName || FALLBACK_CITY.region },
          source: "fallback",
          approximate: true,
          reason: "city-not-in-directory",
        });
      }
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[geo/ip] external geolocation failed:", message);
  }

  // 4. Fallback (ТЗ §3.2: недоступен сервис / отказ — Москва)
  return NextResponse.json({
    city: FALLBACK_CITY,
    source: "fallback",
    approximate: true,
    reason: "service-unavailable",
  });
}
