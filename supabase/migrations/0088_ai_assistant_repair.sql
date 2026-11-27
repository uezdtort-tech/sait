-- =====================================================================
-- 0088_ai_assistant_repair.sql
-- =====================================================================
-- Идемпотентный ремонт цепочки AI-ассистента для стендов, где симптом
-- «Ошибка при создании диалога» (HTTP 500 из /api/ai-assistant/chat).
--
-- Симптом возникает ДО вызова AI-провайдера (Ollama/z-ai) — Ollama ни при
-- чём. Причины, которые закрывает эта миграция:
--   1. Таблица ai_assistant_conversations отсутствует (0012 не применена)
--   2. У таблицы нет части колонок (например, metadata) — старый срез схемы
--   3. В enum user_role отсутствуют значения ролей (вставка role_context падает)
--   4. ai_assistant_logs отсутствует (некритично — только логи)
--
-- НЕ решает (диагностируется через GET /api/ai-assistant/diagnostics):
--   • profiles без строки в auth.users → FK violation; если такие есть,
--     сначала завести им строки в auth.users, иначе CONSTRAINT ниже не добавится.
--
-- Безопасно запускать повторно (все операции IF NOT EXISTS / DO-guarded).
-- =====================================================================

BEGIN;

-- =====================================================================
-- 1. ENUM user_role: добавить недостающие значения (полный список из стенда)
-- =====================================================================
DO $$
DECLARE
  val TEXT;
BEGIN
  FOREACH val IN ARRAY ARRAY[
    'CUSTOMER','CONFECTIONER','ADMIN','SUPER_ADMIN','COURIER','SUPPLIER',
    'VENUE_OWNER','ANIMATOR_AGENCY','RECREATION_CENTER','KIDS_CLUB','GUEST',
    'MODERATOR','SUPPORT','STUDIO','BLOGGER','TASTER','FRANCHISEE',
    'NUTRITIONIST','CORPORATE_CLIENT','QUALITY_INSPECTOR','CERTIFICATION_AGENT',
    'COPYWRITER','FOOD_SERVICE','EVENT_ORGANIZER','PICKUP_POINT','WHOLESALER',
    'INSPECTOR','RECIPE_DEVELOPER','LOYALTY_PARTNER','AI_ASSISTANT'
  ] LOOP
    BEGIN
      -- ADD VALUE требует литерал, а не переменную → динамический SQL
      EXECUTE format('ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS %L', val);
    EXCEPTION
      WHEN duplicate_object THEN NULL;  -- значение уже есть
      WHEN undefined_object THEN
        RAISE WARNING 'Тип public.user_role не существует — создайте его до этой миграции (см. 0012)';
    END;
  END LOOP;
END
$$;

-- =====================================================================
-- 2. Таблица ai_assistant_conversations (зеркало 0012)
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.ai_assistant_conversations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role_context    user_role NOT NULL,
  title           VARCHAR(255),
  message_count   INT NOT NULL DEFAULT 0,
  last_message_at TIMESTAMPTZ,
  is_archived     BOOLEAN NOT NULL DEFAULT FALSE,
  metadata        JSONB DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Докатка недостающих колонок для старых срезов таблицы
ALTER TABLE public.ai_assistant_conversations ADD COLUMN IF NOT EXISTS title           VARCHAR(255);
ALTER TABLE public.ai_assistant_conversations ADD COLUMN IF NOT EXISTS message_count   INT;
ALTER TABLE public.ai_assistant_conversations ADD COLUMN IF NOT EXISTS last_message_at TIMESTAMPTZ;
ALTER TABLE public.ai_assistant_conversations ADD COLUMN IF NOT EXISTS is_archived     BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.ai_assistant_conversations ADD COLUMN IF NOT EXISTS metadata        JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.ai_assistant_conversations ADD COLUMN IF NOT EXISTS updated_at      TIMESTAMPTZ NOT NULL DEFAULT now();

-- FK на auth.users: добавляем ТОЛЬКО если (a) constraint отсутствует,
-- (b) auth.users существует, (c) нет profiles-сирот (иначе INSERT начнёт
-- падать с 23503 для существующих пользователей).
DO $$
DECLARE
  orphan_count INT;
  users_exists BOOLEAN;
  fk_missing   BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables
     WHERE table_schema = 'auth' AND table_name = 'users'
  ) INTO users_exists;

  IF NOT users_exists THEN
    RAISE WARNING 'auth.users отсутствует — FK на ai_assistant_conversations.user_id не добавлен';
    RETURN;
  END IF;

  SELECT COUNT(*)::int INTO orphan_count
    FROM public.profiles p
    LEFT JOIN auth.users au ON au.id = p.id
   WHERE au.id IS NULL;

  IF orphan_count > 0 THEN
    RAISE WARNING 'Найдено % profiles без auth.users — FK не добавлен. Сначала завести строки в auth.users (см. /api/ai-assistant/diagnostics)', orphan_count;
    RETURN;
  END IF;

  SELECT NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.ai_assistant_conversations'::regclass
       AND conname  = 'ai_conversations_user_fk'
  ) INTO fk_missing;

  IF fk_missing THEN
    ALTER TABLE public.ai_assistant_conversations
      ADD CONSTRAINT ai_conversations_user_fk
      FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
    RAISE NOTICE 'FK ai_conversations_user_fk добавлен';
  END IF;
END
$$;

-- =====================================================================
-- 3. Таблица ai_assistant_logs (зеркало 0012; нефатальна, но нужна для аудита)
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.ai_assistant_logs (
  id              BIGSERIAL PRIMARY KEY,
  conversation_id UUID REFERENCES public.ai_assistant_conversations(id) ON DELETE SET NULL,
  user_id         UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  role_context    user_role,
  request_type    VARCHAR(50) NOT NULL CHECK (request_type IN ('chat','forecast','recommendation','auto_reply','voice','other')),
  input_text      TEXT NOT NULL,
  output_text     TEXT,
  input_tokens    INT,
  output_tokens   INT,
  model_used      VARCHAR(100),
  latency_ms      INT,
  was_helpful     BOOLEAN,
  feedback_text   TEXT,
  error_code      VARCHAR(50),
  error_message   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =====================================================================
-- 4. Индексы (как в 0012)
-- =====================================================================
CREATE INDEX IF NOT EXISTS idx_ai_conversations_user ON public.ai_assistant_conversations(user_id, is_archived, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_conversations_role ON public.ai_assistant_conversations(role_context);
CREATE INDEX IF NOT EXISTS idx_ai_logs_conversation ON public.ai_assistant_logs(conversation_id);
CREATE INDEX IF NOT EXISTS idx_ai_logs_user ON public.ai_assistant_logs(user_id);

-- =====================================================================
-- 5. updated_at триггер (как в 0067a)
-- =====================================================================
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_ai_conversations_updated ON public.ai_assistant_conversations;
CREATE TRIGGER trg_ai_conversations_updated
  BEFORE UPDATE ON public.ai_assistant_conversations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- =====================================================================
-- 6. GRANTS (как в 0025)
-- =====================================================================
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_assistant_conversations TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_assistant_logs TO anon, authenticated, service_role;
GRANT USAGE, SELECT ON SEQUENCE ai_assistant_logs_id_seq TO anon, authenticated, service_role;

COMMIT;

-- =====================================================================
-- Самопроверка после применения (выполнить вручную в psql, ожидаем 1 строку):
--   SELECT * FROM public.ai_assistant_conversations LIMIT 1;
-- Или открыть в браузере (под админом): GET /api/ai-assistant/diagnostics
-- =====================================================================
