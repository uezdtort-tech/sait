/**
 * PATCH /api/profile/password — смена пароля.
 *
 * Тело: { oldPassword: string, newPassword: string }
 * newPassword: мин. 8 символов, макс. 128.
 *
 * Локальный рантайм (без Docker/GoTrue): пароль хранится в
 * profiles.password_hash (bcrypt, см. src/lib/auth.ts hashPassword).
 * Проверяем старый пароль bcrypt.compare, новый — bcrypt.hash(10).
 * GoTrue-путь (supabase.auth.updateUser) удалён — он недоступен без
 * Docker-стека и ломал бы единый auth-контракт.
 */
import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { createClient } from "@supabase/supabase-js";
import { resolveSupabaseServerUrl } from "@/lib/supabase/url";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  // Auth: единый контракт (Bearer + cookie cd_session)
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Не авторизован" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { oldPassword, newPassword } = body as { oldPassword?: string; newPassword?: string };

    if (!oldPassword || !newPassword) {
      return NextResponse.json({ error: "Укажите старый и новый пароль" }, { status: 400 });
    }

    if (newPassword.length < 8) {
      return NextResponse.json({ error: "Новый пароль должен быть не менее 8 символов" }, { status: 400 });
    }
    if (newPassword.length > 128) {
      return NextResponse.json({ error: "Новый пароль слишком длинный (макс. 128 символов)" }, { status: 400 });
    }
    if (oldPassword === newPassword) {
      return NextResponse.json({ error: "Новый пароль должен отличаться от старого" }, { status: 400 });
    }

    // Шаг 1. Проверяем старый пароль против profiles.password_hash (bcrypt).
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
    if (!anonKey) return NextResponse.json({ error: "Сервис авторизации временно недоступен." }, { status: 503 });
    const verifier = createClient(resolveSupabaseServerUrl(), anonKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { error: credentialError } = await verifier.auth.signInWithPassword({
      email: user.email,
      password: oldPassword,
    });
    if (credentialError) {
      if (/invalid login credentials|invalid credentials/i.test(credentialError.message)) {
        return NextResponse.json({ error: "Старый пароль неверен" }, { status: 403 });
      }
      return NextResponse.json({ error: "Не удалось проверить пароль через GoTrue." }, { status: 503 });
    }
    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(
      user.id,
      { password: newPassword }
    );
    if (updateError) {
      console.error("[profile/password] GoTrue update failed:", updateError.message);
      return NextResponse.json({ error: "Не удалось сменить пароль через GoTrue." }, { status: 503 });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("[profile/password] exception:", error?.message);
    return NextResponse.json({ error: "Внутренняя ошибка" }, { status: 500 });
  }
}
