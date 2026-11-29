/**
 * auth-reset.ts — одноразовые токены восстановления пароля (локальный рантайм).
 *
 * Контракт флоу «Забыли пароль?»:
 *   1. POST /api/auth/forgot-password {email}
 *      → raw-токен (32 байта cryptoRandom) уходит в письме-ссылке,
 *        в БД — ТОЛЬКО sha256(raw) (утечка дампа не даёт рабочих ссылок).
 *   2. Пользователь открывает /auth/reset-password?token=<raw>
 *   3. POST /api/auth/reset-password {token, newPassword}
 *      → сверяем sha256(token) с token_hash, токен должен быть не истёкшим
 *        и не использованным; атомарно помечаем used_at, пишем новый bcrypt-хэш
 *        в profiles.password_hash и отзываем refresh-токены пользователя.
 *
 * TTL — 60 минут. Повторный forgot-password инвалидирует прежние открытые
 * токены пользователя (used_at = now) — «последняя ссылка побеждает».
 *
 * Таблица: public.password_reset_tokens (0091, RLS без политик — только
 * service-role, т.е. supabaseAdmin).
 */
import { createHash, randomBytes } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { hashIp } from "@/lib/anti-fraud";

export const PASSWORD_RESET_TTL_MINUTES = 60;

interface ResetTokenRow {
  id: string;
  user_id: string;
  expires_at: string;
  used_at: string | null;
}

/** sha256 hex от сырого токена — ровно то, что хранится в token_hash. */
export function hashResetToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

/** Криптостойкий сырой токен для ссылки (64 hex-символа). */
export function generateResetToken(): string {
  return randomBytes(32).toString("hex");
}

/**
 * Создать токен сброса для пользователя. Прежние открытые токены пользователя
 * инвалидируются (used_at = now) — в обращении остаётся только новая ссылка.
 * Возвращает raw-токен (только для письма) и TTL в минутах.
 */
export async function createResetToken(
  userId: string,
  request: Request
): Promise<{ token: string; ttlMinutes: number }> {
  // 1. Инвалидация прежних открытых токенов (best-effort, не фейлит запрос)
  const nowIso = new Date().toISOString();
  const { error: invalidateError } = await supabaseAdmin
    .from("password_reset_tokens")
    .update({ used_at: nowIso })
    .eq("user_id", userId)
    .is("used_at", null);
  if (invalidateError) {
    console.warn("[auth-reset] invalidate previous tokens failed:", invalidateError.message);
  }

  // 2. Новый токен: raw → письмо, sha256(raw) → БД
  const raw = generateResetToken();
  const expiresAt = new Date(
    Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000
  ).toISOString();
  const { error } = await supabaseAdmin.from("password_reset_tokens").insert({
    user_id: userId,
    token_hash: hashResetToken(raw),
    expires_at: expiresAt,
    requested_ip_hash: hashIp(extractRequestIp(request)),
  });
  if (error) {
    throw new Error(`Не удалось создать токен сброса: ${error.message}`);
  }
  return { token: raw, ttlMinutes: PASSWORD_RESET_TTL_MINUTES };
}

/**
 * Атомарно потребить токен: пометить used_at и вернуть userId владельца.
 * Возвращает null, если токен неизвестен / истёк / уже использован / не
 * удалось атомарно пометить (гонка двух запросов с одной ссылкой).
 */
export async function consumeResetToken(rawToken: string): Promise<string | null> {
  const tokenHash = hashResetToken(rawToken);

  // 1. Найти живой токен
  const { data, error } = await supabaseAdmin
    .from("password_reset_tokens")
    .select("id, user_id, expires_at, used_at")
    .eq("token_hash", tokenHash)
    .maybeSingle() as { data: ResetTokenRow | null; error: { message: string } | null };

  if (error) {
    console.error("[auth-reset] token lookup failed:", error.message);
    return null;
  }
  if (!data) return null; // неизвестный токен — единый ответ API
  if (data.used_at) return null; // уже использован
  if (new Date(data.expires_at).getTime() <= Date.now()) return null; // истёк

  // 2. Атомарная пометка «использован» (guarded update — гонка исключена).
  //    ВАЖНО: не используем select("id", { count: "exact", head: true }) —
  //    локальный PostgREST-шим (src/lib/postgrest/translate.ts, handleUpdate)
  //    исполняет UPDATE, но count для PATCH не отдаёт, и guarded-паттерн по
  //    count всегда "проигрывал" гонку, сжигая токен. RETURNING-представление
  //    (select("id") без head) работает одинаково в шиме и в реальном PostgREST.
  const { data: usedRows, error: updateError } = await supabaseAdmin
    .from("password_reset_tokens")
    .update({ used_at: new Date().toISOString() })
    .eq("id", data.id)
    .is("used_at", null)
    .select("id") as { data: { id: string }[] | null; error: { message: string } | null };

  if (updateError) {
    console.error("[auth-reset] token consume failed:", updateError.message);
    return null;
  }
  if (!usedRows || usedRows.length !== 1) return null; // успел другой параллельный запрос

  return data.user_id;
}

function extractRequestIp(request: Request): string {
  const realIp = request.headers.get("x-real-ip");
  if (realIp && realIp.trim().length > 0) return realIp.trim();
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return "0.0.0.0";
}
