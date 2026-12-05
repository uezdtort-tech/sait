/**
 * POST /api/auth/reset-password — установка нового пароля по токену из письма.
 *
 * Логика:
 *   1. Валидация тела: {token, newPassword}, пароль 8..128 символов.
 *   2. Потребить токен (src/lib/auth-reset.ts): sha256-сверка, одноразовость
 *      (used_at), TTL 60 минут, атомарная пометка использования. Любая неудача —
 *      единый ответ 400 «Ссылка недействительна или истекла» (без деталей,
 *      чтобы не помогать перебору).
 *   3. Профиль: должен существовать, не быть удалённым или заблокированным.
 *   4. Новый пароль устанавливается в GoTrue; profiles не хранит отдельную копию.
 *   5. Отзыв refresh-токенов пользователя (refresh_tokens.revokedAt = now) —
 *      украденная «сессия обновления» перестаёт жить. Текущий access-JWT
 *      доживает свой короткий срок (стандартное поведение, как при смене
 *      пароля в профиле).
 *   6. Аудит: audit_log action=password_reset_completed.
 *
 * Ответ об успехе: {success: true} — клиент ведёт пользователя на /login.
 *
 * Соответствие таблицам: password_reset_tokens (0091), profiles.password_hash,
 * refresh_tokens, audit_log.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { consumeResetToken } from "@/lib/auth-reset";
import { safeJsonBody } from "@/lib/http-helpers";

export const runtime = "nodejs";

interface ResetPasswordBody {
  token: string;
  newPassword: string;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    // 1. Валидация тела
    const { data: body, error: parseErr } = await safeJsonBody<ResetPasswordBody>(request);
    if (parseErr || !body) {
      return NextResponse.json({ error: "Невалидный JSON в теле запроса" }, { status: 400 });
    }
    const token = typeof body.token === "string" ? body.token.trim() : "";
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";

    if (!token) {
      return NextResponse.json({ error: "Токен сброса отсутствует" }, { status: 400 });
    }
    if (newPassword.length < 8) {
      return NextResponse.json({ error: "Пароль должен быть не менее 8 символов" }, { status: 400 });
    }
    if (newPassword.length > 128) {
      return NextResponse.json({ error: "Пароль слишком длинный (макс. 128 символов)" }, { status: 400 });
    }

    // 2. Потребить токен (атомарно, одноразово, с TTL)
    const userId = await consumeResetToken(token);
    if (!userId) {
      return NextResponse.json(
        { error: "Ссылка недействительна или истекла. Запросите восстановление пароля заново." },
        { status: 400 }
      );
    }

    // 3. Профиль должен быть живым
    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("id, is_blocked, deleted_at")
      .eq("id", userId)
      .maybeSingle();

    if (profileError || !profile) {
      console.error("[reset-password] profile lookup failed:", profileError?.message);
      return NextResponse.json({ error: "Профиль не найден" }, { status: 404 });
    }
    if (profile.deleted_at) {
      return NextResponse.json(
        { error: "Аккаунт удалён и больше не может использоваться" },
        { status: 403 }
      );
    }
    if (profile.is_blocked) {
      return NextResponse.json(
        { error: "Аккаунт заблокирован. Обратитесь в поддержку." },
        { status: 403 }
      );
    }

    // 4. Новый bcrypt-хэш → profiles.password_hash
    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(
      userId,
      { password: newPassword }
    );
    if (updateError) {
      console.error("[reset-password] GoTrue password update failed:", updateError.message);
      return NextResponse.json(
        { error: "Не удалось сохранить новый пароль в сервисе авторизации." },
        { status: 503 }
      );
    }
    const { error: profileUpdateError } = await supabaseAdmin
      .from("profiles")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", userId);
    if (profileUpdateError) {
      console.warn("[reset-password] profile timestamp update failed:", profileUpdateError.message);
    }

    // 5. Отзыв refresh-токенов пользователя (колонки camelCase — app-JWT система)
    const { error: revokeError } = await supabaseAdmin
      .from("refresh_tokens")
      .update({ revokedAt: new Date().toISOString() })
      .eq("userId", userId)
      .is("revokedAt", null);
    if (revokeError) {
      // Non-fatal: пароль уже сменён, refresh-ротация /api/auth/refresh всё равно
      // сверяет срок жизни; логируем для ревизии.
      console.warn("[reset-password] refresh revoke failed:", revokeError.message);
    }

    // 6. Аудит (non-blocking)
    supabaseAdmin
      .from("audit_log")
      .insert({
        user_id: userId,
        action: "password_reset_completed",
        entity_type: "profiles",
        entity_id: userId,
        metadata: { refreshRevoked: !revokeError },
      })
      .then(() => {
        /* fire-and-forget */
      });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("[reset-password] exception:", error?.message);
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 });
  }
}
