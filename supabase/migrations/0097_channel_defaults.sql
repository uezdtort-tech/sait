-- ============================================================================
-- 0097_channel_defaults.sql — исправление DEFAULT для channel_posts/stories
-- ============================================================================
-- Проект: Уездный кондитер (CONDITERA)
--
-- Зачем: создание публикации через POST /api/channel/posts падало
-- «null value in column "id" violates not-null constraint» — таблица
-- (0017_sync_missing_tables.sql) объявляет "id" TEXT NOT NULL и
-- "updatedAt" TIMESTAMP(3) NOT NULL БЕЗ DEFAULT, а insert payload
-- роутов id/updatedAt не передаёт. Кластеризация тех же дефектов
-- в channel_stories (POST /api/channel/stories).
--
-- Решение: серверные DEFAULT (uuid→text для id, CURRENT_TIMESTAMP для
-- updatedAt). Роуты не меняем — БД генерирует идентификаторы.
--
-- Стиль: идемпотентно (IF EXISTS / DO $$ блоки) — повторный запуск безопасен.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. channel_posts: DEFAULT для id и updatedAt
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'channel_posts' AND column_name = 'id'
  ) THEN
    ALTER TABLE public."channel_posts" ALTER COLUMN "id" SET DEFAULT uuid_generate_v4()::text;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'channel_posts' AND column_name = 'updatedAt'
  ) THEN
    ALTER TABLE public."channel_posts" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2. channel_stories: те же DEFAULT
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'channel_stories' AND column_name = 'id'
  ) THEN
    ALTER TABLE public."channel_stories" ALTER COLUMN "id" SET DEFAULT uuid_generate_v4()::text;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'channel_stories' AND column_name = 'updatedAt'
  ) THEN
    ALTER TABLE public."channel_stories" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
  END IF;
END $$;

COMMENT ON TABLE public."channel_posts" IS
  'Публикации канала кондитеров: карточка → moderation_status=pending → согласование админа → лента + Telegram';
