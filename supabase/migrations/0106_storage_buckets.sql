-- 0106_storage_buckets.sql
-- ============================================================================
-- Бакеты Supabase Storage, реально используемые кодом приложения.
--
-- Контекст (directive 4-d/2): в проде шим /storage/v1 перехватывал трафик,
-- а реальный контейнер supabase-storage (docker-compose.supabase.yml,
-- сервис supabase-storage, порт 5000) простаивал. Включён прозрачный
-- upstream-прокси (STORAGE_UPSTREAM_URL в web) — теперь объекты живут в
-- реальном Storage API, и бакеты обязаны существовать в storage.buckets.
--
-- Сверка с кодом (дефолтные значения; env STORAGE_BUCKET_* в коде НЕ читается):
--   • src/lib/upload-service.ts      → UPLOAD_BUCKET = 'media'
--   • src/app/api/cms/media/route.ts → storage.from('media')
--   • подзадача требует также 'product-media' (подсистема товарных медиа),
--     'avatars' (профили), 'portfolio', 'cms' (CMS-медиа).
--
-- Таблица storage.buckets создаётся compat-миграцией
-- supabase/compat/0000_supabase_compat.sql (столбцы совместимы с реальной
-- схемой Supabase Storage: id text PK, name, public, file_size_limit bigint,
-- allowed_mime_types text[], created_at/updated_at timestamptz) или самим
-- storage-api при запуске Supabase-стека. CREATE TABLE здесь не нужен.
--
-- Идемпотентно: ON CONFLICT (id) DO NOTHING — НЕ перетираем
-- allowed_mime_types/public, уже выставленные 0026/compat (например
-- 'media' с NULL mime-списком и 'avatars'/'portfolio' с image-списками).
-- ============================================================================

INSERT INTO storage.buckets (id, name, public)
VALUES
  ('media',         'media',         true),  -- upload-service.ts UPLOAD_BUCKET + /api/cms/media
  ('product-media', 'product-media', true),  -- подсистема товарных медиа (product-media/*)
  ('avatars',       'avatars',       true),  -- аватары профилей
  ('portfolio',     'portfolio',     true),  -- портфолио кондитеров
  ('cms',           'cms',           true)   -- CMS-медиа
ON CONFLICT (id) DO NOTHING;

COMMENT ON COLUMN storage.buckets."public" IS 'public=true — отдаются через /storage/v1/object/public/{bucket}/... (проксируется шимом в upstream)';
