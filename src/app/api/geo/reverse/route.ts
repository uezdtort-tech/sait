/**
 * POST /api/geo/reverse — обратное геокодирование: lat,lng → город (ТЗ §4.2).
 *
 * Приоритет 2 в цепочке определения города: пользователь разрешил
 * Geolocation API — переводим координаты в город справочника.
 *
 * Реализация: offline-ближайший город из справочника cities (haversine).
 * Осознанное решение вместо внешнего геокодера (Nominatim/Yandex):
 *   - без внешних зависимостей и утечки координат пользователя наружу
 *     (приватность, GDPR-дружелюбно);
 *   - детерминированно работает в self-hosted/sandbox-окружениях без интернета;
 *   - справочник ~сотни строк — расчёт мгновенный.
 * Точность достаточна для задачи (выбор города, не дома).
 *
 * Тело: { lat: number, lng: number } (JSON).
 * Ответ: { city, distanceKm, approximate } — approximate=true, если ближайший
 * город дальше 50 км (пограничные случаи показываем с пометкой в баннере).
 * Валидация входа + rate limit 30/мин.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { enforceRateLimit, getClientIP } from "@/lib/rate-limit";
import { CityRef, FALLBACK_CITY, haversineKm, normalizeCityRow } from "@/lib/cities";

export const runtime = "nodejs";

const CITY_COLUMNS = 'id, name, slug, region, latitude, longitude, "isMajor"';
const POOL_LIMIT = 1000;
const APPROX_THRESHOLD_KM = 50;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const ip = getClientIP(request);
  const blocked = await enforceRateLimit(request, `geo-reverse:${ip}`, 30, 60_000);
  if (blocked) return blocked as NextResponse;

  let body: { lat?: unknown; lng?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Ожидается JSON: { lat, lng }" }, { status: 400 });
  }

  const lat = typeof body.lat === "number" ? body.lat : Number(body.lat);
  const lng = typeof body.lng === "number" ? body.lng : Number(body.lng);

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return NextResponse.json(
      { error: "Некорректные координаты: lat ∈ [-90,90], lng ∈ [-180,180]" },
      { status: 400 }
    );
  }

  try {
    const { data: pool, error } = await supabaseAdmin
      .from("cities")
      .select(CITY_COLUMNS)
      .eq("isActive", true)
      .not("latitude", "is", null)
      .not("longitude", "is", null)
      .limit(POOL_LIMIT);

    if (error) throw new Error(error.message);

    const rows = (pool || []).map(normalizeCityRow);
    if (rows.length === 0) {
      return NextResponse.json({
        city: FALLBACK_CITY,
        distanceKm: null,
        approximate: true,
        reason: "empty-directory",
      });
    }

    let nearest: { city: CityRef; km: number } | null = null;
    for (const c of rows) {
      if (typeof c.latitude !== "number" || typeof c.longitude !== "number") continue;
      const km = haversineKm(lat, lng, c.latitude, c.longitude);
      if (!nearest || km < nearest.km) nearest = { city: c, km };
    }

    if (!nearest) {
      return NextResponse.json({
        city: FALLBACK_CITY,
        distanceKm: null,
        approximate: true,
        reason: "no-coordinates",
      });
    }

    return NextResponse.json({
      city: nearest.city,
      distanceKm: nearest.km,
      approximate: nearest.km > APPROX_THRESHOLD_KM,
      source: "nearest-city",
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[geo/reverse] degraded (fallback Москва):", message);
    // Fail-soft: цепочка определения города не должна падать на деградации БД
    return NextResponse.json({
      city: FALLBACK_CITY,
      distanceKm: null,
      approximate: true,
      reason: "directory-unavailable",
    });
  }
}
