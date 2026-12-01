-- ============================================================
-- Migration 0092: канонизация таблицы recipe_acceptances
--
-- Проблема (schema drift, обнаружен при ревью кабинетов):
--   • Миграция 0010 создала recipe_acceptances как «отметки о
--     приготовлении» (user_id, rating, comment, photo_url).
--   • Prisma-модель RecipeAcceptance и API-роуты
--     /api/confectioner/recipe-acceptances и
--     /api/recipes/[id]/acceptances ожидают «принятые к
--     производству рецепты» (confectioner_id, price_from,
--     price_to, prep_days, status).
--   • Роуты против реальной таблицы падали и молча уходили в
--     fallback (пустой список / audit_logs) — функция «Рецепты
--     к производству» не работала на реальных данных.
--
-- Решение:
--   1) Старые данные сохраняются: таблица переименовывается в
--      recipe_cook_logs (история «приготовил по рецепту»).
--   2) Создаётся каноническая recipe_acceptances в
--      snake_case-конвенции рантайма (supabase), совместимая
--      по смыслу с Prisma-моделью.
--
-- Идемпотентность: повторный запуск безопасен.
-- ============================================================

-- 1) Переименование старой таблицы «отметок о приготовлении»
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'recipe_acceptances'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'recipe_acceptances'
      AND column_name = 'user_id'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'recipe_cook_logs'
  ) THEN
    ALTER TABLE public.recipe_acceptances RENAME TO recipe_cook_logs;
  END IF;
END $$;

-- 2) Каноническая таблица «принятые к производству рецепты»
CREATE TABLE IF NOT EXISTS public.recipe_acceptances (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  recipe_id       UUID NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  confectioner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Ценовой диапазон, за который кондитер готов печь по рецепту
  price_from      INTEGER NOT NULL CHECK (price_from >= 0),
  price_to        INTEGER CHECK (price_to IS NULL OR price_to >= price_from),
  -- За сколько дней до подачи заказа начинать производство
  prep_days       INTEGER NOT NULL DEFAULT 3 CHECK (prep_days BETWEEN 1 AND 60),
  delivery        BOOLEAN NOT NULL DEFAULT true,
  self_pickup     BOOLEAN NOT NULL DEFAULT true,
  notes           TEXT,
  status          TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'paused', 'removed')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Один кондитер принимает рецепт один раз
  UNIQUE (recipe_id, confectioner_id)
);

CREATE INDEX IF NOT EXISTS idx_recipe_acceptances_confectioner
  ON public.recipe_acceptances(confectioner_id);
CREATE INDEX IF NOT EXISTS idx_recipe_acceptances_recipe
  ON public.recipe_acceptances(recipe_id);
CREATE INDEX IF NOT EXISTS idx_recipe_acceptances_status
  ON public.recipe_acceptances(status);

-- 3) Индекс для переименованной таблицы (переименование не меняет
--    имена индексов — даём канонические имена)
CREATE INDEX IF NOT EXISTS idx_recipe_cook_logs_recipe
  ON public.recipe_cook_logs(recipe_id);
CREATE INDEX IF NOT EXISTS idx_recipe_cook_logs_user
  ON public.recipe_cook_logs(user_id);

-- 4) RLS: кондитер управляет только своими принятыми рецептами
ALTER TABLE public.recipe_acceptances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "confectioners manage own acceptances" ON public.recipe_acceptances;
CREATE POLICY "confectioners manage own acceptances"
  ON public.recipe_acceptances FOR ALL
  USING (auth.uid() = confectioner_id)
  WITH CHECK (auth.uid() = confectioner_id);

DROP POLICY IF EXISTS "anyone reads active acceptances" ON public.recipe_acceptances;
CREATE POLICY "anyone reads active acceptances"
  ON public.recipe_acceptances FOR SELECT
  USING (status = 'active');
