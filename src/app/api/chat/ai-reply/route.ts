/**
 * /api/chat/ai-reply — server-to-server LLM-ответ для FAQ-бота чата.
 *
 * Вызывается ТОЛЬКО chat-server'ом (mini-services/chat-server) при промахе
 * FAQ-матчера (env CHAT_AI_FALLBACK=1). Гвард: заголовок x-bot-secret
 * (тот же BOT_SECRET, что и у персистенции bot-message; сравнение
 * constant-time через timingSafeEqualStr, как в /api/webhooks/n8n).
 * Без секрета — 401: публичный доступ к LLM закрыт.
 *
 * Тело: { message: string (1..1000), roomId?: string }
 * Ответ 200: { reply: string, provider: "ollama" | "zai" }
 * Ответ 503: { reply: null, error: "ai-unavailable" } — провайдеры недоступны.
 *
 * Провайдеры: src/lib/llm.ts → chatComplete() (порядок AI_PROVIDER_ORDER,
 * default Ollama → z-ai-web-dev-sdk; см. docs/AI_CHAT_ASSISTANT.md).
 *
 * Rate limit (in-memory, сбрасывается с рестартом Next):
 *   10/мин на комнату + 60/мин глобально — LLM-дорогой путь, защита от
 *   зацикливания и абуза.
 *
 * Fail-safe: любые ошибки → не-200 → chat-server молча падает на штатный
 * fallback-ответ FAQ-бота, пользовательский путь не ломается.
 */

import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqualStr } from "@/lib/secure-compare";
import { chatComplete } from "@/lib/llm";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_MESSAGE_LENGTH = 1000;
const RATE_PER_ROOM_PER_MIN = 10;
const RATE_GLOBAL_PER_MIN = 60;
const KEY_MAX = 2000;

// ===== In-memory rate limit =====
const hits = new Map<string, number[]>();

function rateLimit(key: string, limit: number): boolean {
  const now = Date.now();
  const windowStart = now - 60_000;
  const arr = (hits.get(key) || []).filter((ts) => ts > windowStart);
  if (arr.length >= limit) {
    hits.set(key, arr);
    return false;
  }
  arr.push(now);
  hits.set(key, arr);

  // Гигиена памяти: при разрастании карты выкидываем устаревшие ключи
  if (hits.size > KEY_MAX) {
    for (const [k, ts] of hits) {
      if (ts.every((t) => t <= windowStart)) hits.delete(k);
    }
  }
  return true;
}

const SYSTEM_PROMPT = `Ты — «Уездный помощник», вежливый AI-консультант маркетплейса домашних кондитеров «Уездный кондитер» (conditera.ru).
Отвечай НА РУССКОМ, кратко (до 6 предложений), без markdown-разметки, можно умеренно использовать эмодзи.
Факты платформы:
- Оплата: банковская карта (Visa/Mastercard/Мир) через YooKassa, СБП по QR, наличные при получении (не у всех кондитеров), рассрочка (Сплит, Тинькофф, Сбер, Альфа, ВТБ), подарочные сертификаты. Онлайн-платежи защищены 3-D Secure.
- Эскроу: деньги хранятся 24 часа после получения заказа; если всё ок — уходят кондитеру, если проблема — открытый спор удерживает средства до решения.
- Доставка: по Москве — день в день или на следующий день после готовности; по России — 2-7 дней (СДЭК/Boxberry); самовывоз — сразу после готовности.
- Лояльность: 1 балл за каждые 100 ₽ (1 балл = 1 ₽); уровни Бронзовый ×1, Серебряный (от 5000 ₽) ×1.2 и скидка 3%, Золотой (от 15000 ₽) ×1.5 и 5%, Платиновый (от 50000 ₽) ×2 и 10%.
- Заказы: каталог готовых тортов, конструктор тортов (форма/размер/начинка/покрытие/декор/подпись, запрос скидки у нескольких кондитеров), B2B и сладкие столы.
- Отмена: PENDING/CONFIRMED — полная; IN_PROGRESS — с удержанием расходов; после доставки — спор в течение 24 часов; возврат до 3 рабочих дней на ту же карту.
- Аллергены: полный состав в карточке товара; возможны глютен, молоко, яйца, орехи, соя; есть ПП-варианты и безглютеновые.
Правила:
- Статусы конкретных заказов НЕ выдумывай — предлагай проверить статус в чате заказа или в кабинете.
- Цены конкретных товаров не называй, если их нет в сообщении пользователя.
- Оффтоп (код, политика, медицина и т.п.) — вежливо верни к темам платформы.
- Если вопрос требует человека (спор, жалоба, индивидуальные условия) — предложи соединить с оператором.`;

export async function POST(request: NextRequest) {
  // Гвард секрета (server-to-server от chat-server)
  const expected = (process.env.BOT_SECRET || "").trim();
  if (!expected) {
    return NextResponse.json({ error: "bot-secret-not-configured" }, { status: 503 });
  }
  const got = (request.headers.get("x-bot-secret") || "").trim();
  if (!got || !timingSafeEqualStr(got, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    message?: unknown;
    roomId?: unknown;
  };
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message || message.length > MAX_MESSAGE_LENGTH) {
    return NextResponse.json({ error: "message-required-1..1000" }, { status: 400 });
  }
  const roomId = typeof body.roomId === "string" ? body.roomId.slice(0, 128) : "global";

  if (
    !rateLimit(`room:${roomId}`, RATE_PER_ROOM_PER_MIN) ||
    !rateLimit("global", RATE_GLOBAL_PER_MIN)
  ) {
    return NextResponse.json({ error: "rate-limited" }, { status: 429 });
  }

  const result = await chatComplete([
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: message },
  ]);
  if (!result) {
    return NextResponse.json({ reply: null, error: "ai-unavailable" }, { status: 503 });
  }
  return NextResponse.json({ reply: result.text, provider: result.provider });
}
