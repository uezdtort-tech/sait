-- 0061_florist_role_and_service_category_alignment.sql
-- ============================================================================
-- Gate 19 (Часть I, §6.3): флористика — полноценное направление B2B.
--
-- 1. Роль FLORIST в enum user_role (TS-зеркала: src/lib/types.ts,
--    src/lib/supabase/types.ts; регистрация: /api/auth/register;
--    провайдеры услуг: /api/services SERVICE_PROVIDER_ROLES).
--    ВАЖНО: ALTER TYPE ... ADD VALUE не использует значение в этой же
--    транзакции (ограничение PG12+); prod-мигратор применяет 1 файл = 1 tx.
--
-- 2. Выравнивание категорий service_products с TS-словарём ServiceCategory
--    (Gate 19 §6.1 P0 «привести категории к согласованной модели»):
--    сиды seed_vitrine.sql использовали 'animators'/'show', которых нет в
--    справочнике /services-shop — карточки не попадали ни в один фильтр.
--    Обновления точечные (по фиксированным seed-id), пользовательские
--    строки с другими id не затрагиваются.
-- ============================================================================

-- 1. Новая роль флориста (идемпотентно)
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'FLORIST';

-- 2. Категории seed-услуг → слаги из TS-справочника ServiceCategory
UPDATE public.service_products
SET category = 'animator_hero'
WHERE id = 'cccccccc-0000-4000-8000-000000000001'
  AND category = 'animators';

UPDATE public.service_products
SET category = 'animator_show'
WHERE id = 'cccccccc-0000-4000-8000-000000000002'
  AND category = 'show';
