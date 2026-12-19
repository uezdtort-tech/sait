/**
 * admin.ts — Supabase клиент с SERVICE_ROLE_KEY (полный доступ).
 *
 * ВАЖНО: Использовать ТОЛЬКО на сервере (server components, route handlers).
 * Никогда не импортировать в client components — ключ раскроется!
 *
 * Используется для:
 *   - Администрирования пользователей (бан, удаление)
 *   - Прямого доступа к таблицам в обход RLS
 *   - Запуска Edge Functions programmatically
 *   - Создания storage buckets
 *
 * Usage:
 *   import { supabaseAdmin } from '@/lib/supabase/admin';
 *   await supabaseAdmin.from('user_roles').insert({ user_id, role: 'CONFECTIONER' });
 */

import { createClient } from "@supabase/supabase-js";
import { resolveSupabaseServerUrl } from "./url";

const supabaseUrl = resolveSupabaseServerUrl();
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

// Fail-closed (Z-sec): в production runtime отсутствие service-role ключа —
// отказ старта, а не тихий stub-клиент, маскирующий неработающие админ/RLS
// операции. Исключение — фаза сборки (NEXT_PHASE=phase-production-build,
// `next build`): при пререндере (например, sitemap) env может отсутствовать,
// там — stub + warning, сборка не обязана иметь живую БД (контракт auth.ts).
const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";
const _isStub = !supabaseUrl || !serviceRoleKey;
if (_isStub) {
  if (process.env.NODE_ENV === "production") {
    if (isBuildPhase) {
      console.warn(
        "[supabase/admin] SUPABASE_SERVICE_ROLE_KEY not set during production build — " +
          "using stub. RUNTIME will refuse to start without the real key."
      );
    } else {
      throw new Error(
        "[supabase/admin] SUPABASE_SERVICE_ROLE_KEY отсутствует в production. " +
          "Отказ запуска: admin-операции (обход RLS, бан/удаление, storage) не могут " +
          "работать со stub-ключом. Задайте реальный service-role ключ в окружении."
      );
    }
  } else {
    console.warn(
      "[supabase/admin] SUPABASE_SERVICE_ROLE_KEY not set. Admin operations will fail."
    );
  }
}

export const supabaseAdmin = createClient(
  supabaseUrl,
  serviceRoleKey || "stub-service-key",
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    db: {
      schema: "public",
    },
    global: {
      headers: {
        "X-Client-Info": "conditera-admin/1.0",
      },
    },
  }
);

// ===== GoTrue Auth Admin клиент — отдельный URL, т.к. GoTrue и PostgREST — разные сервисы =====
// Используется для auth.admin.* операций: createUser, generateLink, verifyOtp
// SUPABASE_AUTH_URL должен указывать на GoTrue (conditera-supabase-auth:9999)
const authUrl = process.env.SUPABASE_AUTH_URL;
const _isAuthStub = !authUrl || !serviceRoleKey;
if (_isAuthStub && process.env.NODE_ENV === "production" && !isBuildPhase) {
  console.warn(
    "[supabase/admin] SUPABASE_AUTH_URL not set. Auth admin operations will fail."
  );
}

export const supabaseAdminAuth = createClient(
  authUrl || "http://conditera-supabase-auth:9999",
  serviceRoleKey || "stub-service-key",
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: {
      headers: {
        "X-Client-Info": "conditera-admin-auth/1.0",
      },
    },
  }
);

/**
 * Проверить, сконфигурирован ли admin-клиент (есть ли env).
 * Если false — admin operations будут падать в runtime.
 * Используйте для guard в опасных операциях.
 */
export function isAdminConfigured(): boolean {
  return !_isStub;
}

// Types helper
export type SupabaseAdminClient = typeof supabaseAdmin;
export type SupabaseAdminAuthClient = typeof supabaseAdminAuth;