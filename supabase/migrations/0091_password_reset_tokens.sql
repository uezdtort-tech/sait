-- ============================================================================
-- 0091_password_reset_tokens.sql — одноразовые токены восстановления пароля
-- ============================================================================
-- Проект: Уездный кондитер (CONDITERA)
--
-- Зачем: локальный рантайм работает БЕЗ Supabase GoTrue (/auth/v1/* → 501),
-- поэтому флоу «Забыли пароль?» обязан существовать на собственном контракте:
--   POST /api/auth/forgot-password — создать токен + отправить письмо
--   POST /api/auth/reset-password  — проверить токен и задать новый пароль
--
-- Безопасность:
--   • В БД хранится ТОЛЬКО sha256-хэш токена (token_hash) — утечка дампа не
--     даёт рабочие ссылки.
--   • Токен одноразовый (used_at) и короткоживущий (expires_at, 60 минут,
--     проверяется в API).
--   • Повторный запрос сброса инвалидирует прежние токены пользователя
--     (API выставляет used_at всем открытым токенам до создания нового).
--   • RLS включён и политик НЕТ: таблицу читает/пишет только service-role
--     (supabaseAdmin) через PostgREST-шим; anon/authenticated не видят ничего.
--     Держать сырые токены в client-доступной таблице нельзя.
--
-- Идемпотентно: CREATE TABLE/INDEX IF NOT EXISTS, повторный запуск безопасен.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Таблица password_reset_tokens
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id           UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  token_hash        TEXT NOT NULL UNIQUE,                 -- sha256(raw_token) hex
  expires_at        TIMESTAMPTZ NOT NULL,                 -- created_at + 60 мин
  used_at           TIMESTAMPTZ,                          -- NOT NULL-гвард одноразовости
  requested_ip_hash TEXT,                                 -- sha256(IP) — GDPR/152-ФЗ, без raw IP
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.password_reset_tokens IS
  'Одноразовые токены восстановления пароля (sha256-хэши, TTL 60 минут). Чтение/запись только service-role.';

CREATE INDEX IF NOT EXISTS idx_prt_user_id  ON public.password_reset_tokens (user_id);
CREATE INDEX IF NOT EXISTS idx_prt_expires  ON public.password_reset_tokens (expires_at);

-- ---------------------------------------------------------------------------
-- 2. RLS: políticas НЕТ — таблица полностью закрыта от anon/authenticated.
--    supabaseAdmin (service_role) обходит RLS и обслуживает оба API-роута.
-- ---------------------------------------------------------------------------
ALTER TABLE public.password_reset_tokens ENABLE ROW LEVEL SECURITY;
