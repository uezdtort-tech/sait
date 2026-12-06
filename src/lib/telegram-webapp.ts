/**
 * telegram-webapp.ts — серверная валидация Telegram WebApp initData.
 *
 * Пробел из аудита (2026-12): /api/telegram/webapp доверял полю `user` из
 * initData без проверки подписи — любой мог подделать identity (спуфинг
 * user_id в Mini App). Теперь подпись проверяется HMAC-SHA256 по алгоритму
 * Telegram (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app):
 *
 *   secret_key      = HMAC_SHA256(key="WebAppData", message=BOT_TOKEN)
 *   data_check_str  = все поля initData кроме `hash`, отсортированные по key,
 *                     соединённые как "key=value" через "\n"
 *   computed_hash   = HMAC_SHA256(key=secret_key, message=data_check_str), hex
 *   ok              = timingSafeEqual(computed_hash, hash)
 *
 * Политики применения:
 *   • production: fail-closed — нет TELEGRAM_BOT_TOKEN или подпись/срок не
 *     сошлись → initData считается гостевой (user=null).
 *   • dev: без токена допустим мягкий разбор (warn), чтобы локальный Mini App
 *     работал без реального бота (см. /api/telegram/webapp).
 *
 * Функции чистые и синхронные (node:crypto) — безопасны для edge? Нет:
 * используется node:crypto, роуты должны быть runtime="nodejs".
 */

import { createHmac, timingSafeEqual } from "crypto";

export interface TelegramWebAppUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  is_premium?: boolean;
}

export type InitDataValidationResult =
  | { ok: true; user: TelegramWebAppUser | null }
  | { ok: false; reason: string };

/** Максимальный возраст auth_date: 24 часа (защита от replay старых initData). */
const MAX_AUTH_DATE_AGE_MS = 24 * 60 * 60 * 1000;

function safeEqualHex(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length || ab.length === 0) return false;
  return timingSafeEqual(ab, bb);
}

/**
 * Валидировать initData из Telegram Mini App.
 * @param initData  сырая строка query-параметра initData
 * @param botToken  TELEGRAM_BOT_TOKEN бота, выпустившего Mini App
 */
export function validateTelegramInitData(
  initData: string,
  botToken: string
): InitDataValidationResult {
  const trimmed = (initData || "").trim();
  if (!trimmed) return { ok: true, user: null };
  if (!botToken) return { ok: false, reason: "bot-token-missing" };

  const params = new URLSearchParams(trimmed);
  const hash = params.get("hash");
  if (!hash) return { ok: false, reason: "hash-missing" };

  // data_check_string: все поля кроме hash, отсортированы по алфавиту
  const pairs: string[] = [];
  for (const [key, value] of params.entries()) {
    if (key === "hash") continue;
    pairs.push(`${key}=${value}`);
  }
  pairs.sort();

  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const computed = createHmac("sha256", secretKey).update(pairs.join("\n")).digest("hex");

  if (!safeEqualHex(computed, hash.toLowerCase())) {
    return { ok: false, reason: "signature-mismatch" };
  }

  // Свежесть: auth_date не старше 24 ч (если поле присутствует)
  const authDate = Number(params.get("auth_date"));
  if (Number.isFinite(authDate) && authDate > 0) {
    const ageMs = Date.now() / 1000 - authDate;
    if (ageMs > MAX_AUTH_DATE_AGE_MS / 1000) {
      return { ok: false, reason: "auth-date-expired" };
    }
  }

  // Подпись валидна → поле user доверяем
  const userParam = params.get("user");
  if (!userParam) return { ok: true, user: null };
  try {
    const user = JSON.parse(userParam) as TelegramWebAppUser;
    if (typeof user?.id !== "number") return { ok: true, user: null };
    return { ok: true, user };
  } catch {
    return { ok: true, user: null };
  }
}

/**
 * Мягкий разбор user из initData БЕЗ проверки подписи — ТОЛЬКО для dev
 * (NODE_ENV !== "production"). В production запрещено использовать.
 */
export function parseInitDataUnsafeDev(initData: string): TelegramWebAppUser | null {
  if (process.env.NODE_ENV === "production") return null;
  const params = new URLSearchParams(initData || "");
  const userParam = params.get("user");
  if (!userParam) return null;
  try {
    const user = JSON.parse(userParam) as TelegramWebAppUser;
    return typeof user?.id === "number" ? user : null;
  } catch {
    return null;
  }
}
