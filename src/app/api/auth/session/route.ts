import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { verifyAccessToken, type JwtPayload } from "@/lib/auth";
import {
  SESSION_COOKIE,
  clearSessionCookies,
} from "@/lib/session-cookies";
import { supabaseAdmin, isAdminConfigured } from "@/lib/supabase/admin";
import { isE2ETestAuthStubEnabled } from "@/lib/dev-auth";

/**
 * GET /api/auth/session — проверка текущей сессии (единый контракт).
 *
 * Источники (по порядку):
 *   0. Authorization: Bearer <accessToken> — server-to-server проверка
 *      (chat-server повторно валидирует JWT из socket.io handshake;
 *     Cookies у межсервисного вызова отсутствуют, поэтому Bearer).
 *   1. App-сессия: cookie cd_session (выпускают /api/auth/login и
 *      /api/auth/2fa/login-verify). Возвращаем user + accessToken —
 *      accessToken нужен клиенту для socket.io handshake чата.
 *   2. Supabase GoTrue-сессия (sb-* cookies) — как раньше.
 *
 * ZV33-8d FIX A (D1): заблокированный пользователь (profiles.is_blocked)
 * больше НЕ получает 200 + свежий accessToken — 403 {"error":"ACCOUNT_BLOCKED"}
 * + сессионные cookie очищаются (раньше блокировка гоняла сессию до истечения
 * JWT; login уже отказывал, а session/refresh продолжали поддерживать).
 *
 * Возвращает:
 *   - 200 + { user, accessToken? } если авторизован
 *   - 200 + { user: null } если не авторизован
 *   - 403 { error: "ACCOUNT_BLOCKED" } + cookie очищены, если заблокирован
 */

/**
 * Валидация app-JWT (cd_session cookie или Bearer) → NextResponse с user,
 * либо null (токен невалиден/не app-JWT → вызывающий уходит в следующую ветку).
 *
 * Display-name + блокировка: профиль — источник истины (ZV33-8d FIX A).
 * is_blocked нужен ДО выпуска/подтверждения сессии: заблокированный
 * пользователь не должен получать 200 + accessToken.
 */
async function resolveAppTokenUser(token: string): Promise<NextResponse | null> {
  const payload = (await verifyAccessToken(token)) as JwtPayload | null;
  const userId = payload?.userId || (payload as { sub?: string } | null)?.sub;
  if (!payload || !userId) return null;

  // Проверяем старые app-JWT через GoTrue: неподтверждённая почта или
  // недоступный production Auth не должны сохранять авторизованный UI.
  if (isE2ETestAuthStubEnabled()) {
    // E2E-only: login-route already restricts token issuance to demo allowlist.
  } else if (!isAdminConfigured()) {
    if (process.env.NODE_ENV === "production") {
      return clearSessionCookies(NextResponse.json(
        { error: "Сервис авторизации временно недоступен." },
        { status: 503 }
      ));
    }
  } else {
    const { data: authRecord, error: authRecordError } =
      await supabaseAdmin.auth.admin.getUserById(userId);
    if (authRecordError || !authRecord?.user) {
      return clearSessionCookies(NextResponse.json(
        { error: "Не удалось проверить состояние аккаунта." },
        { status: 503 }
      ));
    }
    if (!authRecord.user.email_confirmed_at) {
      return clearSessionCookies(NextResponse.json(
        { code: "EMAIL_NOT_CONFIRMED", error: "Подтвердите адрес электронной почты." },
        { status: 403 }
      ));
    }
  }

  let displayName =
    (payload as { name?: string }).name ||
    payload.email?.split("@")[0] ||
    "Пользователь";
  try {
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("name, is_blocked")
      .eq("id", userId)
      .maybeSingle() as {
        data: { name: string | null; is_blocked: boolean | null } | null;
        error: unknown;
      };
    if (profile?.name) displayName = profile.name;
    if (profile?.is_blocked) {
      // D1: отказ + очистка сессионных cookie (cd_session/cd_refresh) —
      // без выпуска/продления токенов. На Bearer-ветке cookie не прикрепляются
      // к запросу — вызов безвреден.
      const blockedResponse = NextResponse.json(
        { error: "ACCOUNT_BLOCKED", message: "Аккаунт заблокирован" },
        { status: 403 }
      );
      return clearSessionCookies(blockedResponse);
    }
  } catch (dbErr) {
    // профиль недоступен — используем claim/префикс (fail-open на имя;
    // блокировку при ошибке БД не проверяем — тот же fail-open, что в
    // getUserFromRequest blocked-check для GET: маршрут — чтение (GET),
    // R3 разрешает fail-open только для чтения; мутирующие запросы этого
    // пользователя будут отклонены fail-closed проверкой в auth.ts).
    console.warn(
      "[auth/session] profile lookup failed (GET fail-open):",
      dbErr instanceof Error ? dbErr.message : String(dbErr)
    );
  }
  return NextResponse.json({
    user: {
      id: userId,
      email: payload.email || "",
      name: displayName,
      roles: payload.roles || [],
      accountType: payload.accountType || "",
    },
    accessToken: token,
    sessionMode: "app",
    expires: null,
  });
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  // === 0. Bearer (server-to-server: chat-server повторная валидация) ===
  // Регресс: route читал только cookie, а chat-server присылает Bearer —
  // все socket-handshake отвергались «auth: unauthorized», чат падал в
  // офлайн-режим. Логика идентична cookie-ветке (тот же verifyAccessToken +
  // блокировка через profiles); clearSessionCookies на Bearer-ветке безвреден
  // (cookie к межсервисному вызову не прикрепляются).
  const authHeader = request.headers.get("authorization") || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const bearerToken = authHeader.slice(7).trim();
    const bearerResult = await resolveAppTokenUser(bearerToken);
    if (bearerResult) return bearerResult;
    // Бearer невалиден → дальше cookie-ветки не проверяем: вызов без cookie
    // всё равно дошёл бы до GoTrue-ветки с { user: null }.
    return NextResponse.json({ user: null }, { status: 200 });
  }

  // === 1. App-сессия (cd_session) ===
  const appToken = request.cookies.get(SESSION_COOKIE)?.value;
  if (appToken) {
    const cookieResult = await resolveAppTokenUser(appToken);
    if (cookieResult) return cookieResult;
  }
  // === 2. Supabase GoTrue-сессия ===
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json({ user: null }, { status: 200 });
  }

  const response = NextResponse.json({});

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  try {
    const { data: { user }, error } = await supabase.auth.getUser();

    if (error || !user) {
      return NextResponse.json({ user: null }, { status: 200 });
    }

    // Загрузить profile + roles
    const [profileRes, rolesRes] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).single(),
      supabase.from("user_roles").select("role, is_active").eq("user_id", user.id).eq("is_active", true),
    ]);

    // ZV33-8d FIX A: заблокированный через GoTrue-сессию — тот же контракт 403
    if (profileRes.data?.is_blocked) {
      const blockedResponse = NextResponse.json(
        { error: "ACCOUNT_BLOCKED", message: "Аккаунт заблокирован" },
        { status: 403 }
      );
      return clearSessionCookies(blockedResponse);
    }

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: profileRes.data?.name || user.email?.split("@")[0],
        avatar_url: profileRes.data?.avatar_url || user.user_metadata?.avatar_url || null,
        roles: (rolesRes.data || []).map((r) => r.role),
      },
      profile: profileRes.data,
      expires: null,
    });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}
