/**
 * browser.ts — Supabase клиент для браузера (client components).
 *
 * Использует @supabase/ssr для автоматического управления cookies
 * (access token + refresh token в httpOnly cookies).
 *
 * Usage:
 *   import { supabaseBrowser } from '@/lib/supabase/browser';
 *   const { data: { user } } = await supabaseBrowser.auth.getUser();
 */

import { createBrowserClient } from "@supabase/ssr";
import { resolveSupabaseBrowserUrl, SUPABASE_COOKIE_NAME } from "./url";

const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

// Fail-closed (Z-sec): в production отсутствие anon key — явный краш загрузки
// клиентского бандла вместо «приложение открылось, но авторизация молча не
// работает» (NEXT_PUBLIC_* инлайнятся в бандл при сборке; crash = сборка была
// сделана без обязательных public-env). Build-phase — stub + warning.
if (!supabaseAnonKey) {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    throw new Error(
      "[supabase/browser] NEXT_PUBLIC_SUPABASE_ANON_KEY отсутствует в production-бандле. " +
        "Отказ загрузки: пересоберите с обязательным NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
  }
  console.warn(
    "[supabase/browser] NEXT_PUBLIC_SUPABASE_ANON_KEY not set. " +
      "Auth will not work. Using stub client."
  );
}

// Браузерный URL: для локального стека — same-origin (см. url.ts),
// для прода — env-домен как есть.
const supabaseUrl = resolveSupabaseBrowserUrl();

export const supabaseBrowser = createBrowserClient(
  supabaseUrl,
  supabaseAnonKey || "stub-anon-key",
  { cookieOptions: { name: SUPABASE_COOKIE_NAME } }
);

/**
 * Проверить, сконфигурирован ли browser-клиат.
 */
export function isBrowserConfigured(): boolean {
  return Boolean(supabaseAnonKey);
}

// Types helper — использовать для типизации ответов
export type SupabaseBrowserClient = typeof supabaseBrowser;
