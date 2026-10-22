/**
 * POST /api/auth/reset-password/confirm — подтверждение восстановления (шаг 2).
 *
 * Body: { token, password }
 *   • token — одноразовый, TTL 30 мин, в БД хеш SHA-256 (timing-safe сравнение);
 *   • password — минимум 8 символов (паритет с регистрацией).
 * Успех: profiles.password_hash обновляется (bcrypt), все предыдущие токены
 * пользователя инвалидируются. Rate-limit: 5 / 15 мин / IP.
 */

import { NextRequest, NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { hashPassword } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const buckets = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 15 * 60 * 1000;
const LIMIT = 5;

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const b = buckets.get(ip);
  if (!b || b.resetAt < now) {
    buckets.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  b.count += 1;
  return b.count > LIMIT;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local";
  if (rateLimited(ip)) {
    return NextResponse.json({ error: "Слишком много запросов, попробуйте позже" }, { status: 429 });
  }

  let token = "";
  let password = "";
  try {
    const body = (await req.json()) as { token?: string; password?: string };
    token = body.token ?? "";
    password = body.password ?? "";
  } catch {
    return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
  }
  token = (token ?? "").trim();
  password = password ?? "";
  if (!token) {
    return NextResponse.json({ error: "Токен не передан" }, { status: 400 });
  }
  if (password.length < 8) {
    return NextResponse.json({ error: "Пароль должен быть не короче 8 символов" }, { status: 400 });
  }

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const { data: rows } = await supabaseAdmin
    .from("password_reset_tokens")
    .select("id, user_id, token_hash, expires_at, used_at")
    .eq("token_hash", tokenHash)
    .limit(1) as { data: { id: string; user_id: string; token_hash: string; expires_at: string; used_at: string | null }[] | null };

  const row = rows?.[0];
  // Одинаковый ответ для «не найден/просрочен/использован» — не раскрываем причину
  if (
    !row ||
    row.used_at ||
    new Date(row.expires_at).getTime() < Date.now() ||
    row.token_hash.length !== tokenHash.length ||
    !timingSafeEqual(Buffer.from(row.token_hash), Buffer.from(tokenHash))
  ) {
    return NextResponse.json({ error: "Ссылка недействительна или устарела" }, { status: 400 });
  }

  const passwordHash = await hashPassword(password);

  const { error: updErr } = await supabaseAdmin
    .from("profiles")
    .update({ password_hash: passwordHash })
    .eq("id", row.user_id);

  if (updErr) {
    console.error("[reset-password/confirm] password update failed:", updErr.message);
    return NextResponse.json({ error: "Не удалось обновить пароль" }, { status: 500 });
  }

  // Токен одноразовый + инвалидируем все прочие токены пользователя
  await supabaseAdmin
    .from("password_reset_tokens")
    .update({ used_at: new Date().toISOString() })
    .eq("user_id", row.user_id);

  return NextResponse.json({ ok: true, message: "Пароль обновлён, войдите с новым паролем" });
}
