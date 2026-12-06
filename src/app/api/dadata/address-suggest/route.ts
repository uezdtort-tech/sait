/**
 * POST /api/dadata/address-suggest
 *
 * Точные адресные подсказки для доставки через DaData Suggestions API.
 * Используется: чекаут (адрес доставки), профиль покупателя (адреса),
 * юридический адрес при регистрации юрлица.
 *
 * Ключи DADATA_* — только серверные (никогда не отдаём клиенту).
 * Бесплатная подписка dadata.ru: 10 000 запросов/день — защищаем квоту
 * тройным барьером: rate limit по IP + TTL-кэш на сервере (lib/dadata.ts)
 * + debounce на клиенте.
 *
 * Body: { query: string (2..200), count?: 1..10, city?: string }
 *   city — необязательный фильтр подсказок одним городом (локация покупателя).
 *
 * Auth: публичный (адресные подсказки доступны и на гостевых формах),
 * защита от абьюза — rate limit по IP.
 * Деградация: если DADATA_API_KEY не настроен — configured:false,
 * клиент не тратит запросы и работает обычным текстовым вводом.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { suggestAddresses, isDaDataConfigured } from "@/lib/dadata";
import { enforceRateLimit, getClientIP, RATE_LIMITS } from "@/lib/rate-limit";

export const runtime = "nodejs";

const bodySchema = z.object({
  query: z.string().min(2, "Минимум 2 символа").max(200),
  count: z.number().int().min(1).max(10).default(8),
  // Город-фильтр: подсказки приоритетно внутри локации пользователя
  city: z.string().max(100).optional(),
});

export async function POST(req: NextRequest) {
  try {
    // Rate limit по IP: защита бесплатной квоты DaData (10k/день)
    const ip = getClientIP(req);
    const blocked = await enforceRateLimit(req, `dadata-address:${ip}`, RATE_LIMITS.api.limit, RATE_LIMITS.api.windowMs);
    if (blocked) return blocked as NextResponse;

    if (!isDaDataConfigured()) {
      // Мягкая деградация: подсказки отключены, клиент не спамит запросами
      return NextResponse.json({ suggestions: [], configured: false });
    }

    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      return NextResponse.json({ error: "Некорректный JSON" }, { status: 400 });
    }

    const parsed = bodySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Некорректный запрос", detail: parsed.error.issues.map((i) => i.message).join("; ") },
        { status: 400 }
      );
    }

    const { query, count, city } = parsed.data;

    // locations — фильтр DaData: сначала подсказки внутри выбранного города.
    // Если в городе ничего не найдено, DaData сам расширит поиск по стране.
    const locations = city ? [{ city }] : undefined;
    const suggestions = await suggestAddresses(query, count, locations);

    return NextResponse.json({ suggestions, configured: true });
  } catch (error) {
    console.error("POST /api/dadata/address-suggest error:", error);
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 });
  }
}
