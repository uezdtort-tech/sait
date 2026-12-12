-- ============================================================================
-- 0105_email_inbound.sql — поддержка входящих писем в email_messages
-- (mini-services/smtp-server — настоящий SMTP-сервер песочницы, аналог Mailpit,
--  плюс ранее мёртвый /api/email/inbound).
--
-- Контекст (факты из кода и live-схемы):
--   • 0019 задал CHECK direction IN ('incoming','sent','draft'), но
--     admin-email-tab.tsx и /api/email/list различают inbound/outbound по
--     direction = 'received' | 'sent', а /api/email/inbound пишет 'received'
--     → INSERT нарушал CHECK (входящие вообще не могли сохраниться).
--   • /api/email/inbound пишет received_at — колонки не было (silent-фейл).
--   • src/lib/email.ts после успешной SMTP-отправки пишет external_id —
--     колонки не было → статус отправленного письма залипал в 'pending'.
--   • SMTP-сервис хранит сырое MIME-письмо в raw_source (диагностика).
--
-- Идемпотентно: безопасно запускать повторно (надёжные проверки IF NOT EXISTS /
-- DROP CONSTRAINT IF EXISTS). Не трогает RLS и данные.
-- ============================================================================

-- 1. direction: добавить 'received' (используется UI/мини-сервисом/вебхуком).
--    Legacy-значение 'incoming' из 0019 остаётся валидным.
ALTER TABLE public.email_messages
  DROP CONSTRAINT IF EXISTS email_messages_direction_check;
ALTER TABLE public.email_messages
  ADD CONSTRAINT email_messages_direction_check
  CHECK (direction IN ('incoming', 'received', 'sent', 'draft'));

-- 2. Колонки: время приёма, сырое MIME, внешний ID сообщения
ALTER TABLE public.email_messages
  ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ;
ALTER TABLE public.email_messages
  ADD COLUMN IF NOT EXISTS raw_source TEXT;
ALTER TABLE public.email_messages
  ADD COLUMN IF NOT EXISTS external_id TEXT;

-- 3. Индекс под выборку входящих (список «Входящие» сортируется по времени)
CREATE INDEX IF NOT EXISTS idx_email_messages_received_at
  ON public.email_messages (received_at DESC)
  WHERE received_at IS NOT NULL;

-- 4. Комментарии (совместимы с 0019)
COMMENT ON COLUMN public.email_messages.direction IS
  'incoming/received — полученное, sent — отправленное, draft — черновик';
COMMENT ON COLUMN public.email_messages.received_at IS
  'Время приёма входящего письма (SMTP mini-service или /api/email/inbound)';
COMMENT ON COLUMN public.email_messages.raw_source IS
  'Сырое MIME-сообщение (полный wire-формат) от SMTP-сервера';
COMMENT ON COLUMN public.email_messages.external_id IS
  'Message-ID/ID у провайдера: nodemailer info.messageId (src/lib/email.ts)';
