/**
 * POST /api/auth/forgot-password — запрос письма восстановления пароля.
 *
 * Логика:
 *   1. Anti-fraud: не более 5 запросов в час / 15 в сутки с IP
 *      (action=password_reset, src/lib/anti-fraud.ts) — защита от mail-bombing.
 *   2. Валидация email (формат, lowercase).
 *   3. Поиск профиля в profiles по email.
 *   4. Если профиль жив (не deleted_at) — создать одноразовый токен
 *      (src/lib/auth-reset.ts: в БД только sha256, TTL 60 минут, прежние
 *      открытые токены инвалидируются) и отправить письмо с ссылкой
 *      {APP_URL}/auth/reset-password?token=<raw> (шаблон EMAIL_TEMPLATES.password_reset).
 *   5. Ответ ВСЕГДА одинаковый 200 (anti-enumeration): по ответу нельзя
 *      понять, существует ли email в системе.
 *
 * Dev-режим: если SMTP не настроен (sendEmail вернёт success=false), в ответ
 * добавляется devResetLink — ТОЛЬКО при NODE_ENV !== "production". В проде
 * ссылка существует только в письме.
 *
 * Соответствие таблицам: profiles (поиск по email), password_reset_tokens
 * (0091), email_messages (журнал писем), audit_log (событие запроса).
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { checkFraudLimit } from "@/lib/anti-fraud";
import { createResetToken, PASSWORD_RESET_TTL_MINUTES } from "@/lib/auth-reset";
import { sendTemplateEmail } from "@/lib/email";
import { safeJsonBody } from "@/lib/http-helpers";

export const runtime = "nodejs";

interface ForgotPasswordBody {
  email: string;
}

/** Базовый URL для ссылки из письма: env → origin запроса (dev-фолбэк). */
function resolveAppUrl(request: NextRequest): string {
  const envUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "");
  if (envUrl) return envUrl;
  return request.nextUrl.origin;
}

/**
 * Письмо уходит только живому профилю; для OAuth-аккаунтов без пароля ссылка
 * служит «задать пароль» — текст шаблона это покрывает.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    // 1. Anti-fraud (fail-open внутри checkFraudLimit)
    const fraudCheck = await checkFraudLimit(request, "password_reset");
    if (!fraudCheck.allowed) {
      const retryAfter = Math.ceil((fraudCheck.resetAt - Date.now()) / 1000);
      return NextResponse.json(
        { error: fraudCheck.reason, retryAfter },
        { status: 429, headers: { "Retry-After": String(retryAfter) } }
      );
    }

    // 2. Валидация тела
    const { data: body, error: parseErr } = await safeJsonBody<ForgotPasswordBody>(request);
    if (parseErr || !body) {
      return NextResponse.json({ error: "Невалидный JSON в теле запроса" }, { status: 400 });
    }
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Укажите корректный email" }, { status: 400 });
    }

    // Единый текст ответа (anti-enumeration) — возвращается во всех ветках ниже
    const genericMessage =
      "Если такой email зарегистрирован, мы отправили на него письмо со ссылкой для восстановления пароля.";

    // 3. Профиль по email (мягкие проверки: удалён — письмо не уходит)
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("id, email, name, deleted_at")
      .eq("email", email)
      .maybeSingle();

    if (!profile || profile.deleted_at) {
      // Нет пользователя в системе — ответ такой же, письмо не отправляем
      return NextResponse.json({ success: true, message: genericMessage });
    }

    // 4. Токен + письмо
    const { token, ttlMinutes } = await createResetToken(profile.id, request);
    const resetUrl = `${resolveAppUrl(request)}/auth/reset-password?token=${token}`;
    const name = profile.name || profile.email?.split("@")[0] || "пользователь";

    const sendResult = await sendTemplateEmail("password_reset", {
      to: profile.email,
      toName: name,
      userId: profile.id,
      // template убран: имя шаблона — первый аргумент sendTemplateEmail,
      // лишнее свойство ломало типизацию (TS2353).
      params: {
        name,
        resetUrl,
        expiresIn: `${ttlMinutes} минут`,
      },
    });

    if (!sendResult.success) {
      console.warn("[forgot-password] email delivery failed (SMTP?):", sendResult.error);
    }

    // 5. Аудит (non-blocking; сырой IP не храним — см. GDPR/152-ФЗ в anti-fraud)
    supabaseAdmin
      .from("audit_log")
      .insert({
        user_id: profile.id,
        action: "password_reset_requested",
        entity_type: "profiles",
        entity_id: profile.id,
        metadata: { emailSent: sendResult.success },
      })
      .then(() => {
        /* fire-and-forget */
      });

    // 6. Единый 200; devResetLink — только в dev без SMTP (см. шапку файла)
    const payload: Record<string, unknown> = { success: true, message: genericMessage };
    if (process.env.NODE_ENV !== "production" && !sendResult.success) {
      payload.devResetLink = resetUrl;
    }

    return NextResponse.json(payload);
  } catch (error: any) {
    console.error("[forgot-password] exception:", error?.message);
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 });
  }
}
