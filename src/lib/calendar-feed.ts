/**
 * calendar-feed.ts — серверная библиотека ICS-фидов расписания кондитера.
 *
 * Z-calendar (2026-12): собственная реализация «синхронизации с внешним
 * календарём» (аналог этой возможности не копировался ниоткуда — токен stateless,
 * без таблиц и миграций). Кондитер получает персональную ссылку-фид вида
 *   /api/confectioner/calendar-feed.ics?u=<userId>&t=<hmac>
 * и добавляет её в Google/Яндекс/Apple календарь — расписание заказов
 * (даты доставки) подгружается автоматически.
 *
 * Токен = первые 32 hex-символа HMAC-SHA256(userId, секрет).
 * Секрет — серверный env (JWT_SECRET/AUTH_SECRET → SUPABASE_SERVICE_ROLE_KEY
 * → DATABASE_URL как последний fallback для dev-рантайма). Stateless: никаких
 * записей в БД, отзыв доступа = смена секрета (rotten через deploy).
 *
 * Безопасность: фид отдаёт ТОЛЬКО расписание самого кондитера (номер заказа,
 * дата/время доставки, статус, сумма) и доступен только по персональному токену.
 */

import { HttpError } from "@/lib/http-helpers";

const FEED_SCOPE = "conditera-calendar-feed-v1";
const TOKEN_LENGTH = 32; // hex-символов

/** Разделённый секрет фида (fail-closed): приоритет JWT/AUTH, затем service-role, затем DATABASE_URL (dev). */
function getFeedSecret(): string {
  const secret =
    process.env.JWT_SECRET ||
    process.env.AUTH_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.DATABASE_URL ||
    "";
  if (!secret.trim()) {
    throw new HttpError(500, "Календарь-фид недоступен: не задан серверный секрет");
  }
  return secret;
}

/** HMAC-SHA256(userId, secret) → первые 32 hex-символа (Web Crypto, node runtime). */
async function computeFeedToken(userId: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(getFeedSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${FEED_SCOPE}:${userId}`)
  );
  const hex = Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return hex.slice(0, TOKEN_LENGTH);
}

/** Сгенерировать токен фида для пользователя. */
export async function getCalendarFeedToken(userId: string): Promise<string> {
  return computeFeedToken(userId);
}

/**
 * Проверить (u, t) из запроса к фиду. Постоянное время сравнения — защита от
 * timing-атак на hex-токен. Возвращает true, только если токен совпал.
 */
export async function verifyCalendarFeedToken(
  userId: string,
  token: string
): Promise<boolean> {
  if (!userId || !token) return false;
  const expected = await computeFeedToken(userId);
  if (token.length !== expected.length) return false;
  // Constant-time сравнение hex-строк
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
  }
  return diff === 0;
}

/** Экранирование текста по RFC 5545 §3.3.11 (TEXT). */
export function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** YYYYMMDDTHHMMSS в локальном времени сервера (floating time — корректно для личных фидов). */
export function icsDateTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `T${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}
