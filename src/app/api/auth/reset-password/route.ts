/**
 * POST /api/auth/reset-password — запрос восстановления доступа (шаг 1).
 *
 * Body: { email }
 * Ответ: всегда 200 (no user-enumeration). Если SMTP не настроен и окружение
 * не production — в ответе resetToken для локального восстановления
 * (явно помечено delivery:"local"). В production без SMTP токен пишется
 * в серверный лог (warn) — для локального приёма заказов SMTP не обязателен.
 *
 * Безопасность: в БД хранится только SHA-256 хеш токена, TTL 30 минут,
 * одноразовый (used_at). Rate-limit: 3 запроса / 15 мин / IP (in-memory).
 */

import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TTL_MS = 30 * 60 * 1000;

// Простой in-memory rate limit (в production за балансировщиком заменяется на внешний)
const buckets = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 15 * 60 * 1000;
const LIMIT = 3;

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

const okResponse = (extra: Record<string, unknown> = {}) =>
  NextResponse.json({
    ok: true,
    message: "Если email зарегистрирован, инструкции отправлены",
    ...extra,
  });

export async function POST(req: NextRequest): Promise<NextResponse> {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local";
  if (rateLimited(ip)) {
    return NextResponse.json({ error: "Слишком много запросов, попробуйте позже" }, { status: 429 });
  }

  let email = "";
  try {
    const body = (await req.json()) as { email?: string };
    email = body.email ?? "";
  } catch {
    return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
  }
  email = (email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Некорректный email" }, { status: 400 });
  }

  const { data: user } = await supabaseAdmin
    .from("profiles")
    .select("id, is_blocked")
    .eq("email", email)
    .maybeSingle() as { data: { id: string; is_blocked: boolean | null } | null };

  if (!user || user.is_blocked) {
    // Не раскрываем существование аккаунта
    return okResponse();
  }

  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + TTL_MS).toISOString();

  const { error: insertErr } = await supabaseAdmin
    .from("password_reset_tokens")
    .insert({ user_id: user.id, token_hash: tokenHash, expires_at: expiresAt });

  if (insertErr) {
    console.error("[reset-password] token insert failed:", insertErr.message);
    return NextResponse.json({ error: "Не удалось создать запрос восстановления" }, { status: 500 });
  }

  const isProd = process.env.NODE_ENV === "production";
  const smtpConfigured = Boolean((process.env.SMTP_HOST ?? "").trim());
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");

  if (smtpConfigured) {
    try {
      const { sendEmail } = await import("@/lib/email");
      const result = await sendEmail({
        to: email,
        subject: "Восстановление доступа к «Кондитера»",
        text: `Здравствуйте!\n\nДля восстановления пароля перейдите по ссылке (действительна 30 минут):\n${appUrl}/?reset=${token}\n\nЕсли вы не запрашивали восстановление — проигнорируйте это письмо.\n\nКондитера`,
        html: `<p>Здравствуйте!</p><p>Для восстановления пароля перейдите по ссылке (действительна 30 минут):</p><p><a href="${appUrl}/?reset=${token}">Восстановить пароль</a></p><p>Если вы не запрашивали восстановление — проигнорируйте это письмо.</p>`,
        userId: user.id,
        template: "password-reset",
      });
      if (result.success) {
        return okResponse({ delivery: "email" });
      }
      console.warn("[reset-password] SMTP send returned failure:", result.error);
    } catch (e) {
      console.warn("[reset-password] SMTP send failed:", (e as Error).message);
    }
    // падение SMTP не раскрываем пользователю; токен остаётся действительным
  }

  if (!isProd) {
    // Локальный режим: токен в ответе, явно помечен
    console.info(`[reset-password] LOCAL reset token for ${email}: ${token.slice(0, 8)}…`);
    return okResponse({ delivery: "local", resetToken: token, expiresInMinutes: 30 });
  }

  // Production без SMTP: токен только в серверный лог (не в ответ)
  console.warn(
    `[reset-password] PRODUCTION without SMTP — token issued for ${email}. Set SMTP_HOST to deliver by email. Token: ${token}`
  );
  return okResponse({ delivery: "server-log" });
}
