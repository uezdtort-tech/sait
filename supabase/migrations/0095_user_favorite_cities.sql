-- ============================================================================
-- 0095_user_favorite_cities.sql — избранные локации покупателя
-- ============================================================================
-- Проект: Уездный кондитер (CONDITERA)
--
-- Зачем (указание владельца, 2026-12): покупатель должен уметь заказывать
-- «как в своей локации, так и в нескольких выбранных» — возможность добавлять
-- и удалять локации в своём избранном и профиле поиска. Справочник cities
-- есть (0090), адреса есть (addresses, 0001) — но нет привязки
-- «пользователь ↔ любимые города»:
--   • чекаут подставляет сохранённые города/адреса;
--   • город-селектор показывает «Избранные города» рядом с недавними;
--   • заказ можно оформить в любую из сохранённых локаций.
--
-- Стиль: camelCase в кавычках (как в 0017+), RLS, идемпотентно
-- (IF NOT EXISTS / DO $$ блоки) — повторный запуск безопасен.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Таблица user_favorite_cities
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_favorite_cities (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  "userId"   UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  "cityId"   TEXT NOT NULL REFERENCES public.cities(id) ON DELETE CASCADE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE ("userId", "cityId")            -- один город один раз в избранном
);

CREATE INDEX IF NOT EXISTS idx_user_favorite_cities_user ON public.user_favorite_cities ("userId");
CREATE INDEX IF NOT EXISTS idx_user_favorite_cities_city ON public.user_favorite_cities ("cityId");

COMMENT ON TABLE public.user_favorite_cities IS
  'Избранные локации покупателя: города для быстрого заказа и фильтрации каталога';

-- ---------------------------------------------------------------------------
-- 2. RLS — пользователь видит и меняет только СВОИ избранные локации
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'user_favorite_cities'
  ) THEN
    ALTER TABLE public.user_favorite_cities ENABLE ROW LEVEL SECURITY;

    CREATE POLICY user_favorite_cities_select ON public.user_favorite_cities
      FOR SELECT USING (auth.uid() = "userId");
    CREATE POLICY user_favorite_cities_insert ON public.user_favorite_cities
      FOR INSERT WITH CHECK (auth.uid() = "userId");
    CREATE POLICY user_favorite_cities_delete ON public.user_favorite_cities
      FOR DELETE USING (auth.uid() = "userId");
    -- UPDATE не даём: строка не редактируется, только add/remove
  END IF;
END $$;
