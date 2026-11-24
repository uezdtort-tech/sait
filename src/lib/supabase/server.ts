/**
 * server.ts — Supabase клиент для сервера (Server Components, Route Handlers).
 *
 * Использует @supabase/ssr с cookies API Next.js 16.
 * Автоматически читает/записывает access и refresh tokens в httpOnly cookies.
 *
 * Usage:
 *   import { createSupabaseServerClient } from '@/lib/supabase/server';
 *   const supabase = await createSupabaseServerClient();
 *   const { data: { user } } = await supabase.auth.getUser();
 */

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { resolveSupabaseServerUrl, SUPABASE_COOKIE_NAME } from "./url";

const supabaseUrl = resolveSupabaseServerUrl();
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

// Fail-closed (Z-sec): в production runtime отсутствие anon key — отказ старта
// вместо stub-клиента, который маскировал бы неработающую авторизацию.
// Build-phase (NEXT_PHASE=phase-production-build) — stub + warning, чтобы
// сборка не требовала живой БД/GoTrue (контракт src/lib/auth.ts).
if (!supabaseAnonKey) {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    throw new Error(
      "[supabase/server] NEXT_PUBLIC_SUPABASE_ANON_KEY отсутствует в production. " +
        "Отказ запуска: авторизация не может работать со stub-ключом."
    );
  }
  console.warn(
    "[supabase/server] NEXT_PUBLIC_SUPABASE_ANON_KEY not set. " +
      "Auth will not work" +
      (process.env.NODE_ENV === "production" ? " after build (runtime requires the real key)." : ". Using stub client.")
  );
}

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();

  return createServerClient(
    supabaseUrl,
    supabaseAnonKey || "stub-anon-key",
    {
      cookieOptions: { name: SUPABASE_COOKIE_NAME },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // The `setAll` method was called from a Server Component.
            // Это нормально — middleware обновит сессию.
          }
        },
      },
    }
  );
}

// Singleton для использования в server components
let cachedClient: Awaited<ReturnType<typeof createSupabaseServerClient>> | null = null;

export async function getSupabaseServer(): Promise<Awaited<ReturnType<typeof createSupabaseServerClient>>> {
  if (!cachedClient) {
    cachedClient = await createSupabaseServerClient();
  }
  return cachedClient;
}
