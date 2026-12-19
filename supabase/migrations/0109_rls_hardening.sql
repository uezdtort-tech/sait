-- 0109_rls_hardening.sql
-- ============================================================================
-- RLS hardening: закрытие «unrestricted»-таблиц.
--
-- Проблема (выявлено 2026-12-18, см. docs/RLS_HARDENING_2026-12-18.md):
--   миграция 0010 выдала массовый GRANT SELECT ON ALL TABLES IN SCHEMA public
--   TO anon, authenticated. Часть таблиц при этом создана БЕЗ RLS =>
--   через PostgREST-shim /rest/v1 любой посетитель (роль anon, ключ публичный)
--   читает приватные данные: bookings, purchases, refunds, voice, knowledge и др.
--
-- Решение — две категории:
--   A. Приватные/сервисные: ENABLE ROW LEVEL SECURITY БЕЗ политик
--      (= deny-all для anon/authenticated) + REVOKE ALL у обеих ролей.
--   B. Публичный каталог: ENABLE RLS + политика FOR SELECT USING (true)
--      + явный GRANT SELECT (поведение не меняется, linter-clean).
--
-- Гарантии совместимости:
--   • service_role: BYPASSRLS — не затронут (n8n, shim-админ);
--   • приложение: читает БД через pg.Pool (superuser) / supabaseAdmin —
--     RLS-bypass, фронтенд через /rest/v1 не ходит (проверено 2026-12-18);
--   • auth.users НЕ трогаем — штатный дизайн Supabase (защита грантами);
--   • владельцы таблиц (supabase_admin) — RLS без FORCE не ограничивает.
--
-- Идемпотентно: gварды to_regclass/pg_roles; повторный запуск безопасен.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  t text;
  role_exists boolean;
  cat_a text[] := ARRAY[
    'public.ai_tool_calls',
    'public.knowledge_chunks',
    'public.knowledge_documents',
    'public.knowledge_embeddings',
    'public.knowledge_sources',
    'public.notification_deliveries',
    'public.notification_outbox',
    'public.notification_templates',
    'public.ai_assistant_logs',
    'public.product_price_audit',
    'public.yookassa_refund_events',
    'public.recipe_purchases',
    'public.recipe_subscriptions',
    'public.service_bookings',
    'public.voice_consents',
    'public.voice_sessions',
    'public.loyalty_cross_actions',
    'public.loyalty_point_exchanges'
  ];
  cat_b text[] := ARRAY[
    'public.decor_products',
    'public.recipe_marketplace',
    'public.product_price_history',
    'public.loyalty_partners'
  ];
BEGIN
  -- ---------- Категория A: приватные/сервисные — deny-all ----------
  FOREACH t IN ARRAY cat_a LOOP
    IF to_regclass(t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', t);
      SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') INTO role_exists;
      IF role_exists THEN
        EXECUTE format('REVOKE ALL ON TABLE %s FROM anon', t);
      END IF;
      SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') INTO role_exists;
      IF role_exists THEN
        EXECUTE format('REVOKE ALL ON TABLE %s FROM authenticated', t);
      END IF;
    END IF;
  END LOOP;

  -- ---------- Категория B: публичный каталог — RLS + public read ----------
  FOREACH t IN ARRAY cat_b LOOP
    IF to_regclass(t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', t);
      EXECUTE format('DROP POLICY IF EXISTS rls_public_read ON %s', t);
      EXECUTE format('CREATE POLICY rls_public_read ON %s FOR SELECT USING (true)', t);
      SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') INTO role_exists;
      IF role_exists THEN
        EXECUTE format('GRANT SELECT ON TABLE %s TO anon', t);
      END IF;
      SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') INTO role_exists;
      IF role_exists THEN
        EXECUTE format('GRANT SELECT ON TABLE %s TO authenticated', t);
      END IF;
    END IF;
  END LOOP;
END $$;

COMMIT;
