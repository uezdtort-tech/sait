-- 0107_tz31_alignment.sql
-- Выравнивание схемы с ТЗ v3.1 и Master Prompt v4 (2026-12-13).
-- Все изменения АДДИТИВНЫЕ и ИДЕМПОТЕНТНЫЕ (безопасен повторный прогон).
-- Реестр соответствия: docs/TZ_V3.1_ALIGNMENT.md
--
-- Охват:
--   1. Prisma-совместимый enum "UserRole" — добить до полного состава ролей ТЗ (30).
--   2. pgvector — установка если расширение доступно (есть в целевом Supabase
--      Runtime; в embedded vanilla-PG разработке может отсутствовать — тогда
--      RAG-эмбеддинги работают в документированном jsonb-фолбэке).
--   3. RAG-подсистема (ТЗ реестр v3.1 «RAG»; Master v4 §16):
--      knowledge_sources / knowledge_documents / knowledge_chunks /
--      knowledge_embeddings — та же БД conditera, отдельная RAG-БД запрещена.
--   4. Собственная подсистема уведомлений (Master v4 §19):
--      notification_outbox (transactional outbox) / notification_templates /
--      notification_deliveries / notification_provider_configs.
--      n8n не владеет этими таблицами.
--   5. Журнал продуктовых AI-инструментов (Master v4 §15.2): ai_tool_calls.
--   6. Голосовой интерфейс (Master v4 §18): voice_sessions / voice_consents —
--      без хранения аудио по умолчанию (audio_retained=false).
--
-- Прямой расчёт покупатель↔кондитер уже реализован таблицей direct_payments
-- (дубликат direct_settlements не создаётся). Escrow-таблицы сохранены как
-- выключенная будущая capability (ТЗ реестр v3.1 «Платежи»).

-- ── 1. Полный состав ролей ТЗ в Prisma-совместимом enum ─────────────────────
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'RECIPE_DEVELOPER';
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'LOYALTY_PARTNER';
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'AI_ASSISTANT';
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'INSPECTOR';

-- ── 2. pgvector (ветка окружения фиксируется в knowledge_embeddings) ────────
DO $$ BEGIN
  CREATE EXTENSION IF NOT EXISTS vector;
  RAISE NOTICE 'pgvector: INSTALLED — knowledge_embeddings uses vector(1536) + HNSW';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pgvector: UNAVAILABLE in this runtime — knowledge_embeddings uses jsonb fallback (target Supabase Runtime gets vector column automatically on re-run)';
END $$;

-- ── 3. RAG: источники знаний ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS knowledge_sources (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  kind        text NOT NULL DEFAULT 'manual',   -- manual | url | file | org_internal | recipe_private
  url         text,
  license     text,
  acl_scope   text NOT NULL DEFAULT 'public',   -- public | staff | org:<id> | private:<user_id>
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS knowledge_documents (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id   uuid REFERENCES knowledge_sources(id) ON DELETE CASCADE,
  title       text NOT NULL,
  language    text NOT NULL DEFAULT 'ru',
  version     integer NOT NULL DEFAULT 1,
  status      text NOT NULL DEFAULT 'draft',    -- draft | indexed | published | archived | revoked
  valid_until date,                             -- дата актуальности (ТЗ §16.2)
  owner_id    uuid,                             -- profiles.id (владелец/основание использования)
  metadata    jsonb NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_knowledge_documents_source ON knowledge_documents(source_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_documents_status ON knowledge_documents(status);

CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
  seq         integer NOT NULL,
  content     text NOT NULL,
  tokens      integer,
  metadata    jsonb NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, seq)
);

CREATE TABLE IF NOT EXISTS knowledge_embeddings (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chunk_id   uuid NOT NULL UNIQUE REFERENCES knowledge_chunks(id) ON DELETE CASCADE,
  model      text NOT NULL,                     -- фиксируется в конфигурации (ТЗ §16.1)
  dim        integer NOT NULL,
  normalized boolean NOT NULL DEFAULT false,
  embedding  jsonb,                             -- фолбэк: [float...] массив (без pgvector)
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN knowledge_embeddings.embedding IS
  'Вектор эмбеддинга. Целевой Supabase Runtime (pgvector): type vector(N) — добавляется миграцией при наличии расширения. Embedded dev-PG без pgvector: jsonb-массив float (документированный фолбэк, полнотекстовый поиск PostgreSQL продолжает работать).';

-- Ветка с pgvector: замена jsonb-колонки на vector + HNSW-индекс.
-- Выполняется только в окружениях, где расширение реально установлено.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') THEN
    ALTER TABLE knowledge_embeddings
      ADD COLUMN IF NOT EXISTS embedding_vec vector(1536);
    CREATE INDEX IF NOT EXISTS idx_knowledge_embeddings_hnsw
      ON knowledge_embeddings USING hnsw (embedding_vec vector_cosine_ops);
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'knowledge_embeddings: vector branch skipped (%)', SQLERRM;
END $$;

-- ── 4. Собственная подсистема уведомлений (владелец — Conditera) ───────────
CREATE TABLE IF NOT EXISTS notification_outbox (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type      text NOT NULL,                -- доменное событие-источник
  aggregate_type  text,
  aggregate_id    text,
  payload         jsonb NOT NULL DEFAULT '{}',
  status          text NOT NULL DEFAULT 'pending', -- pending|processing|sent|failed|dead
  attempts        integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz,
  last_error      text,
  idempotency_key text UNIQUE,
  correlation_id  text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  processed_at    timestamptz
);
CREATE INDEX IF NOT EXISTS idx_notification_outbox_status ON notification_outbox(status, next_attempt_at);

CREATE TABLE IF NOT EXISTS notification_templates (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code       text NOT NULL,
  channel    text NOT NULL,                     -- email|sms|in_app|telegram
  locale     text NOT NULL DEFAULT 'ru',
  version    integer NOT NULL DEFAULT 1,
  subject    text,
  body       text NOT NULL,
  variables  jsonb NOT NULL DEFAULT '{}',
  is_active  boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (code, channel, locale, version)
);

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  outbox_id           uuid REFERENCES notification_outbox(id) ON DELETE SET NULL,
  recipient_user_id   uuid,                     -- profiles.id
  masked_destination  text,                     -- только маска: a***@domain, +7***123
  channel             text NOT NULL,
  provider            text,
  template_code       text,
  template_version    integer,
  status              text NOT NULL DEFAULT 'queued', -- queued|sent|delivered|bounced|complained|failed
  provider_message_id text,
  attempts            integer NOT NULL DEFAULT 0,
  last_error          text,
  correlation_id      text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  sent_at             timestamptz,
  delivered_at        timestamptz
);
CREATE INDEX IF NOT EXISTS idx_notification_deliveries_status ON notification_deliveries(status, created_at);
CREATE INDEX IF NOT EXISTS idx_notification_deliveries_correlation ON notification_deliveries(correlation_id);

CREATE TABLE IF NOT EXISTS notification_provider_configs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel    text NOT NULL,
  provider   text NOT NULL,                     -- smtp | sms_provider | telegram | ...
  is_active  boolean NOT NULL DEFAULT false,
  priority   integer NOT NULL DEFAULT 100,
  config     jsonb NOT NULL DEFAULT '{}',       -- ССЫЛКИ на secret store; значения секретов здесь запрещены
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (channel, provider)
);

-- ── 5. Журнал продуктовых AI-инструментов (изолирован от developer MCP) ────
CREATE TABLE IF NOT EXISTS ai_tool_calls (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid REFERENCES ai_assistant_conversations(id) ON DELETE SET NULL,
  user_id         uuid,                        -- profiles.id (субъект)
  role            text,                        -- активная роль контекста
  tool_name       text NOT NULL,
  args            jsonb NOT NULL DEFAULT '{}', -- без секретов
  target          text,
  result_summary  text,
  authorized      boolean NOT NULL DEFAULT false, -- решение серверной авторизации
  correlation_id  text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ai_tool_calls_conversation ON ai_tool_calls(conversation_id);
CREATE INDEX IF NOT EXISTS idx_ai_tool_calls_user ON ai_tool_calls(user_id, created_at);

-- ── 6. Голосовой интерфейс: сессии и согласия (аудио не храним) ─────────────
CREATE TABLE IF NOT EXISTS voice_sessions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid,
  channel        text NOT NULL DEFAULT 'chat',  -- chat | standalone
  stt_provider   text,
  tts_provider   text,
  language       text NOT NULL DEFAULT 'ru',
  audio_retained boolean NOT NULL DEFAULT false, -- по умолчанию аудио НЕ хранится (v4 §18)
  started_at     timestamptz NOT NULL DEFAULT now(),
  ended_at       timestamptz
);
CREATE INDEX IF NOT EXISTS idx_voice_sessions_user ON voice_sessions(user_id, started_at);

CREATE TABLE IF NOT EXISTS voice_consents (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL,
  consent_type text NOT NULL,                 -- mic_access | audio_storage | ...
  granted_at   timestamptz,
  revoked_at   timestamptz,
  UNIQUE (user_id, consent_type)
);

-- ── 7. RLS: включается только в Supabase-окружении (роли authenticated/anon) ─
-- В embedded dev-PG системных ролей Supabase нет — RLS не включается,
-- что не нарушает ТЗ (RLS обязательна в целевом Runtime; см. реестр).
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    ALTER TABLE knowledge_sources          ENABLE ROW LEVEL SECURITY;
    ALTER TABLE knowledge_documents        ENABLE ROW LEVEL SECURITY;
    ALTER TABLE knowledge_chunks           ENABLE ROW LEVEL SECURITY;
    ALTER TABLE knowledge_embeddings       ENABLE ROW LEVEL SECURITY;
    ALTER TABLE notification_outbox        ENABLE ROW LEVEL SECURITY;
    ALTER TABLE notification_templates     ENABLE ROW LEVEL SECURITY;
    ALTER TABLE notification_deliveries    ENABLE ROW LEVEL SECURITY;
    ALTER TABLE notification_provider_configs ENABLE ROW LEVEL SECURITY;
    ALTER TABLE ai_tool_calls              ENABLE ROW LEVEL SECURITY;
    ALTER TABLE voice_sessions             ENABLE ROW LEVEL SECURITY;
    ALTER TABLE voice_consents             ENABLE ROW LEVEL SECURITY;

    -- knowledge: публичное чтение published, остальное через service-role
    CREATE POLICY knowledge_sources_public_read ON knowledge_sources
      FOR SELECT TO authenticated, anon USING (is_active AND acl_scope = 'public');
    CREATE POLICY knowledge_documents_public_read ON knowledge_documents
      FOR SELECT TO authenticated, anon USING (status = 'published');
    CREATE POLICY knowledge_chunks_public_read ON knowledge_chunks
      FOR SELECT TO authenticated, anon USING (
        EXISTS (SELECT 1 FROM knowledge_documents d
                WHERE d.id = document_id AND d.status = 'published'));

    -- notification_deliveries / outbox / ai_tool_calls / voice: только владелец
    CREATE POLICY notification_deliveries_owner ON notification_deliveries
      FOR SELECT TO authenticated USING (recipient_user_id = auth.uid());
    CREATE POLICY voice_sessions_owner ON voice_sessions
      FOR SELECT TO authenticated USING (user_id = auth.uid());
    CREATE POLICY voice_consents_owner ON voice_consents
      FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
    -- Полные записи во все таблицы — через service-role (default deny для anon/authenticated).
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'RLS setup skipped: %', SQLERRM;
END $$;
