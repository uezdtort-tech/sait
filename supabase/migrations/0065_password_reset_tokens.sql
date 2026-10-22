-- 0065_password_reset_tokens.sql
-- Local Deployment Readiness (Этап 4): восстановление доступа.
--
-- Пробел: среди auth-эндпоинтов (login/logout/register/refresh/session/2fa/oauth)
-- не было recovery-механизма — забытый пароль блокировал аккаунт навсегда.
--
-- Механика (без user-enumeration):
--   POST /api/auth/reset-password {email} → всегда 200; при существующем email
--     создаётся одноразовый токен (TTL 30 мин), в БД — только SHA-256-хеш.
--     Доставка: SMTP (если задан SMTP_HOST) иначе dev-режим — токен в ответе
--     ТОЛЬКО вне production (локальный запуск), в production без SMTP токен
--     попадает только в лог сервера (warn), владелец поднимает SMTP для боя.
--   POST /api/auth/reset-password/confirm {token, password} → bcrypt-хеш
--     обновляется, токен помечается использованным.

CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_password_reset_token_hash
  ON public.password_reset_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_password_reset_user
  ON public.password_reset_tokens(user_id, created_at DESC);

ALTER TABLE public.password_reset_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.password_reset_tokens FROM anon, authenticated;
-- Таблица не читается пользователями вообще (только service_role через бэкенд)
