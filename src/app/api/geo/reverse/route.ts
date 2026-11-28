/**
 * POST /api/geo/reverse — обратное геокодирование (контракт v1.0, ТЗ §4.2).
 *
 * Body: { latitude: number, longitude: number }
 *
 * Ответ: ApiResponse<ReverseGeoData>
 *   найден:          200 { data: { city, distance, source: 'geolocation' } }
 *   не найден:       404 { data: { city: null,
 *                                   nearest: CityWithDistance,
 *                                   source: 'geolocation' } }
 *   невалидное тело: 400 { data: null, error: { code: 'BAD_REQUEST', message } }
 *
 * Порог «не найден»: ближайший город дальше 50 км (областные/сельские точки).
 * Клиент (useDetectCity) в случае 404 предлагает nearest с пометкой
 * «ближайший город» — ТЗ §5 «Город не найден в базе → ближайший крупный».
 *
 * Реализация: offline-ближайший город из справочника cities (haversine).
 * Осознанное решение вместо внешнего геокодера (Nominatim/Yandex):
 *   - координаты пользователя не покидают сервер (приватность);
 *   - детерминированно работает в self-hosted/sandbox без интернета;
 *   - справочник ~сотни строк — расчёт < 5 мс.
 * Rate limit: 60/мин с IP (контракт владельца: search + geo/* единый лимит).
 */
import { NextRequest, NextResponse } from "next/server";
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import { reverseGeoBodySchema } from "@/lib/validations/city";
import { getCitiesSnapshot } from "@/lib/cities-cache";
import type { City, ReverseGeoResponse } from "@/types/city";
import { FALLBACK_CITY, haversineKm } from "@/lib/cities";

export const runtime = "nodejs";

const NOT_FOUND_THRESHOLD_KM = 50;

function apiError(status: number, code: string, message: string): NextResponse {
  return NextResponse.json({ data: null, error: { code, message } }, { status });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const ip = getClientIP(request);
  const rl = await rateLimit({ key: `geo-reverse:${ip}`, limit: 60, windowMs: 60_000 });
  if (!rl.success) {
    return apiError(429, "RATE_LIMITED", `Превышен лимит 60 запросов/мин. Повторите через ${rl.retryAfterSec} с.`);
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Ожидается JSON: { latitude, longitude }");
  }

  // Клиенты могут прислать lat/lng-алиасы — нормализуем до контракта
  const bodyObj = (rawBody ?? {}) as Record<string, unknown>;
  const candidate = {
    latitude: bodyObj.latitude ?? bodyObj.lat,
    longitude: bodyObj.longitude ?? bodyObj.lng,
  };
  const parsed = reverseGeoBodySchema.safeParse(candidate);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message || "Некорректные координаты: latitude ∈ [-90,90], longitude ∈ [-180,180]";
    return apiError(400, "BAD_REQUEST", message);
  }
  const { latitude: lat, longitude: lng } = parsed.data;

  try {
    const snapshot = await getCitiesSnapshot();

    let nearest: { city: City; km: number } | null = null;
    for (const c of snapshot) {
      if (typeof c.latitude !== "number" || typeof c.longitude !== "number") continue;
      const km = haversineKm(lat, lng, c.latitude, c.longitude);
      if (!nearest || km < nearest.km) nearest = { city: c, km };
    }

    if (!nearest) {
      // Справочник пуст/деградировал — fail-soft: фолбэк-город без distance
      const response: ReverseGeoResponse = {
        data: { city: FALLBACK_CITY, source: "geolocation" },
        meta: { approximate: true, reason: "directory-unavailable" },
      };
      return NextResponse.json(response);
    }

    if (nearest.km > NOT_FOUND_THRESHOLD_KM) {
      // Контракт «город не найден»: 404 + ближайший (клиент предложит его)
      const response: ReverseGeoResponse = {
        data: {
          city: null,
          nearest: { ...nearest.city, distance: nearest.km },
          source: "geolocation",
        },
      };
      return NextResponse.json(response, { status: 404 });
    }

    const response: ReverseGeoResponse = {
      data: {
        city: nearest.city,
        distance: nearest.km,
        source: "geolocation",
      },
    };
    return NextResponse.json(response);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[geo/reverse] degraded:", message);
    const response: ReverseGeoResponse = {
      data: { city: FALLBACK_CITY, source: "geolocation" },
      meta: { approximate: true, reason: "directory-unavailable" },
    };
    return NextResponse.json(response);
  }
}
