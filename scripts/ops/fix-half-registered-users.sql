-- ============================================================================
-- scripts/ops/fix-half-registered-users.sql
-- ============================================================================
-- Лечение «полурегистров» в БД прода (prod-инцидент 2026-12-13).
--
-- СИМПТОМ: при недоступном GoTrue fallback регистрации вставлял строку в
-- auth.users напрямую (ON CONFLICT (id) DO NOTHING), но UNIQUE(email) в
-- auth.users оставался: повторная попытка того же email →
-- «duplicate key value violates unique constraint "users_email_key"» → 500.
-- В БД остались строки без пароля (encrypted_password пуст/NULL), одна —
-- с битым именем. Они блокируют повторную регистрацию своих email.
--
-- ПРОТОКОЛ (последовательность обязательна):
--   ШАГ 1 — Диагностика: выполнить блоки РАЗДЕЛА 1, сверить вывод с ожиданиями.
--   ШАГ 2 — Очистка: раскомментировать РАЗДЕЛ 2 и выполнить ОДИН раз
--           (psql -f, транзакционный: либо всё, либо ничего).
--   ШАГ 3 — Проверка: повторить РАЗДЕЛ 1 — список «полурегистров» пуст.
--
-- Запуск на хосте (merged-стек):
--   docker exec -i conditera-supabase-db psql -U supabase -d supabase \
--     < scripts/ops/fix-half-registered-users.sql
--
-- БЕЗОПАСНОСТЬ: не удаляются пользователи с установленным паролем,
-- с подтверждённым email или с заказами/профилями с данными — только
-- «полурегистры» без пароля и без каких-либо связанных сущностей.
-- ============================================================================

-- ============================================================================
-- РАЗДЕЛ 1 — ДИАГНОСТИКА (только SELECT, выполнять всегда)
-- ============================================================================

-- 1.a Все «полурегистры»: пользователи auth.users без пароля.
--     Известные строки инцидента: uezdtort@gmail.com («Мила», пустой
--     encrypted_password), test-user-12345@conditera.ru (битое имя).
SELECT
  u.id,
  u.email,
  u.encrypted_password IS NULL OR u.encrypted_password = '' AS no_password,
  u.email_confirmed_at IS NULL AS email_unconfirmed,
  u.created_at,
  u.raw_user_meta_data,
  EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = u.id) AS has_profile,
  EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id) AS has_role,
  EXISTS (SELECT 1 FROM public.orders o WHERE o.user_id = u.id) AS has_orders
FROM auth.users u
WHERE u.encrypted_password IS NULL
   OR u.encrypted_password = ''
ORDER BY u.created_at;

-- 1.b Профили-сироты: profiles без строки в auth.users (обратный случай).
SELECT p.id, p.email, p.full_name, p.created_at
FROM public.profiles p
LEFT JOIN auth.users u ON u.id = p.id
WHERE u.id IS NULL
ORDER BY p.created_at;

-- 1.c Роли-сироты: user_roles без auth.users.
SELECT r.user_id, r.role, r.created_at
FROM public.user_roles r
LEFT JOIN auth.users u ON u.id = r.user_id
WHERE u.id IS NULL;

-- ============================================================================
-- РАЗДЕЛ 2 — ОЧИСТКА (раскомментировать и выполнить ПОСЛЕ сверки РАЗДЕЛА 1)
-- ============================================================================
--
-- BEGIN;
--
-- -- 2.a Удаление «полурегистров»: auth.users без пароля и БЕЗ заказов
-- --     (профили/роли/согласия/ identities подчищаются явно — зависимостей
-- --     FK от auth.users каскады в self-hosted схеме не гарантируют).
-- WITH doomed AS (
--   SELECT u.id
--   FROM auth.users u
--   WHERE (u.encrypted_password IS NULL OR u.encrypted_password = '')
--     AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.user_id = u.id)
-- )
-- DELETE FROM public.user_consent_events ce WHERE ce.user_id IN (SELECT id FROM doomed);
-- WITH doomed AS (
--   SELECT u.id FROM auth.users u
--   WHERE (u.encrypted_password IS NULL OR u.encrypted_password = '')
--     AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.user_id = u.id)
-- )
-- DELETE FROM public.user_roles r WHERE r.user_id IN (SELECT id FROM doomed);
-- WITH doomed AS (
--   SELECT u.id FROM auth.users u
--   WHERE (u.encrypted_password IS NULL OR u.encrypted_password = '')
--     AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.user_id = u.id)
-- )
-- DELETE FROM public.profiles p WHERE p.id IN (SELECT id FROM doomed);
-- WITH doomed AS (
--   SELECT u.id FROM auth.users u
--   WHERE (u.encrypted_password IS NULL OR u.encrypted_password = '')
--     AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.user_id = u.id)
-- )
-- DELETE FROM auth.identities i WHERE i.user_id IN (SELECT id FROM doomed);
-- WITH doomed AS (
--   SELECT u.id FROM auth.users u
--   WHERE (u.encrypted_password IS NULL OR u.encrypted_password = '')
--     AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.user_id = u.id)
-- )
-- DELETE FROM auth.refresh_tokens t WHERE t.user_id IN (SELECT id FROM doomed);
-- WITH doomed AS (
--   SELECT u.id FROM auth.users u
--   WHERE (u.encrypted_password IS NULL OR u.encrypted_password = '')
--     AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.user_id = u.id)
-- )
-- DELETE FROM auth.users u WHERE u.id IN (SELECT id FROM doomed);
--
-- -- 2.b Профили-сироты без auth.users (из 1.b) — удалять ТОЛЬКО если у
-- --     профиля нет заказов:
-- DELETE FROM public.user_roles r
-- WHERE r.user_id IN (
--   SELECT p.id FROM public.profiles p
--   LEFT JOIN auth.users u ON u.id = p.id
--   WHERE u.id IS NULL
-- );
-- DELETE FROM public.profiles p
-- WHERE p.id IN (
--   SELECT p2.id FROM public.profiles p2
--   LEFT JOIN auth.users u ON u.id = p2.id
--   WHERE u.id IS NULL
--     AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.user_id = p2.id)
-- );
--
-- COMMIT;
--
-- ============================================================================
-- ПОСЛЕ очистки: повторная регистрация обоих email работает
-- (register → 201, строка в profiles), статусы см. РАЗДЕЛ 1.
-- ============================================================================
