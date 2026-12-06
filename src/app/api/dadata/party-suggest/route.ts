/**
 * POST /api/dadata/party-suggest
 *
 * Публичный прокси к DaData Party Suggestions — автозаполнение реквизитов
 * юрлица по ИНН/названию НА ФОРМЕ РЕГИСТРАЦИИ (пользователь ещё не авторизован,
 * поэтому auth-роут /api/organization/suggest здесь недоступен).
 *
 * Функции (запрос владельца, dadata.ru):
 *  - подтверждение ИНН самозанятых (12 цифр, контрольная сумма — ЕГРИП их не содержит),
 *  - ИП и ООО — данные из ЕГРЮЛ/ЕГРИП: наименование, ОГРН, КПП, юр.адрес, руководитель.
 *
 * Защита бесплатной квоты (10k/день): rate limit 10/мин на IP (строже api-пресета —
 * endpoint публичный) + TTL-кэш в lib/dadata.ts + debounce на клиенте.
 * Ключи DADATA_* — только серверные.
 *
 * Body: { query: string (2..100), count?: 1..5 }
 * Ответ: { suggestions: Array<{ inn, ogrn?, kpp?, name, fullName?, opfShort?, status,
 *          managementName?, legalAddress? }>, configured: boolean }
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { suggestOrganizations, isDaDataConfigured } from "@/lib/dadata";
import { enforceRateLimit, getClientIP } from "@/lib/rate-limit";

export const runtime = "nodejs";

const bodySchema = z.object({
  query: z.string().min(2).max(100),
  count: z.number().int().min(1).max(5).default(5),
});

// Публичный endpoint — лимит строже обычного API: 10 запросов/мин на IP
const PARTY_LIMIT = { limit: 10, windowMs: 60_000 };

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIP(req);
    const blocked = await enforceRateLimit(req, `dadata-party:${ip}`, PARTY_LIMIT.limit, PARTY_LIMIT.windowMs);
    if (blocked) return blocked as NextResponse;

    if (!isDaDataConfigured()) {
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

    // suggestOrganizations возвращает лучший матч (TTL-кэш внутри)
    const suggestions = await suggestOrganizations(parsed.data.query);

    return NextResponse.json({ suggestions: suggestions.slice(0, parsed.data.count), configured: true });
  } catch (error) {
    console.error("POST /api/dadata/party-suggest error:", error);
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 });
  }
}
