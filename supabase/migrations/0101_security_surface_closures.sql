-- ============================================================================
-- 0101_security_surface_closures.sql
--
-- Закрытие остаточной RPC/чтения-поверхности PostgREST (выводы аудита
-- исполняемых механизмов 2026-12-07: scripts/db/audit-pg-mechanisms.mjs,
-- evidence: docs/evidence/db-triggers/pg-mechanisms-audit-*.log).
--
-- ФАКТЫ АУДИТА (живая БД, схема 0001..0100):
--   • A1: все ROW-триггеры с событием DELETE теперь с TG_OP-гардом — новых
--     кандидатов класса «NEW при DELETE» нет (фикс 0100 подтверждён).
--   • A2: из 46 SECURITY DEFINER функций наружу (anon/authenticated) выходят
--     только 5 — четыре RLS-хелпера (app_is_admin, app_is_staff,
--     is_platform_admin, can_*_product_slices) и search_products
--     (сознательно сохранён 0077: клиентский UI-поиск). Остальные 41 —
--     только service_role.
--   • A3: из 263 public-таблиц 90 без RLS, но реально читаемых anon/
--     authenticated — 3 (SELECT-грант без RLS): decor_products,
--     schema_migrations, service_bookings. Обе прикладные читаются ТОЛЬКО
--     серверными маршрутами через supabaseAdmin (service_role):
--     src/app/api/decor/products/route.ts:10,53 и
--     src/app/api/services/bookings/route.ts:10,45 — клиентские гранты не
--     нужны. schema_migrations в src/ не упоминается вовсе.
--   • A5: дрейф агрегатов после 0100 — 0 по всем четырём контурам.
--
-- СОДЕРЖАНИЕ:
--   1) DROP public.auto_assign_confectioner(uuid, text): SECURITY DEFINER dead
--      code, меняющий orders.status='CONFIRMED' (0011:290). Вызовов в src/
--      и scripts/ НЕТ (греп 2026-12-07: только probe-trigger-defects.mjs,
--      корректно обрабатывает отсутствие). Grants закрыты ещё 0077; здесь
--      удаляется сама точка входа. Решение согласовано с владельцем
--      («лишняя точка входа для изменения коммерческого состояния»).
--   2) REVOKE SELECT на 3 фактически читаемых anon/authenticated таблицах.
--   3) Профилактические REVOKE на чувствительных таблицах БЕЗ RLS (сегодня
--      грантов нет — no-op; защита от будущих blanket-GRANT'ов вида
--      «GRANT SELECT ON ALL TABLES TO anon» из ранних миграций 0002:572).
--
-- ПОЛИТИКА: forward-only; таблицы не трогаются (только ACL); повторный
-- прогон — no-op. Применение: psql / Supabase SQL-editor; harness после ревью.
--
-- ROLLBACK PLAN (вручную, при необходимости):
--   1) Восстановить функцию (тело из 0011:290-311):
--      CREATE OR REPLACE FUNCTION public.auto_assign_confectioner(
--        p_order_id UUID, p_city TEXT DEFAULT NULL)
--      RETURNS UUID AS $$
--      DECLARE v_confectioner_id UUID;
--      BEGIN
--        SELECT c.id INTO v_confectioner_id
--        FROM public.products p
--        JOIN public.order_items oi ON oi.product_id = p.id
--        WHERE oi.order_id = p_order_id
--        LIMIT 1;
--        IF v_confectioner_id IS NOT NULL THEN
--          UPDATE public.orders SET confectioner_id = v_confectioner_id, status = 'CONFIRMED'
--          WHERE id = p_order_id;
--        END IF;
--        RETURN v_confectioner_id;
--      END;
--      $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
--      GRANT EXECUTE ON FUNCTION public.auto_assign_confectioner(uuid, text) TO service_role;
--   2) Вернуть гранты: GRANT SELECT ON public.decor_products,
--      public.schema_migrations, public.service_bookings TO authenticated;
--      (schema_migrations также TO anon).
-- ============================================================================

-- ============================================================================
-- 1. Удаление dead-code RPC точки входа в коммерческое состояние
-- ============================================================================

DO $$
DECLARE
  v_exists boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'auto_assign_confectioner'
  ) INTO v_exists;
  IF v_exists THEN
    DROP FUNCTION public.auto_assign_confectioner(uuid, text);
    RAISE NOTICE '0101: public.auto_assign_confectioner(uuid, text) удалена (dead code, SECURITY DEFINER, клиентских вызовов нет)';
  ELSE
    RAISE NOTICE '0101: auto_assign_confectioner уже отсутствует (no-op)';
  END IF;
END $$;

-- ============================================================================
-- 2. Закрытие фактического anon/authenticated-чтения (3 таблицы)
--    Серверные маршруты используют supabaseAdmin/service_role — доступ
--    сохраняется; клиентские гранты не нужны (проверено грепом src/).
-- ============================================================================

REVOKE SELECT ON public.decor_products, public.schema_migrations, public.service_bookings
  FROM anon, authenticated, PUBLIC;

-- ============================================================================
-- 3. Профилактическое закрытие чувствительных таблиц БЕЗ RLS (no-op сегодня,
--    страховка от будущих blanket-GRANT). Категории:
--    а) аутентификация/сессии: токены и вызовы не должны читаться клиентом
--       даже при ошибочной выдаче грантов;
--    б) финансы/налоги/аудит: внутренние журналы и коммерческие данные;
--    в) AI-память диалогов и внутренние очереди;
--    г) служебная инфраструктура (миграции, семафоры, maintenance).
--    Таблицы с клиентским чтением в этот список не включены.
-- ============================================================================

-- а) аутентификация / сессии
REVOKE ALL ON public.sessions, public.refresh_tokens, public.two_factor_challenges,
  public.users
  FROM anon, authenticated, PUBLIC;

-- б) финансы / налоги / аудит / фрод
REVOKE ALL ON public.audit_logs, public.action_logs, public.financial_audit_logs,
  public.order_fraud_logs, public.tax_reports, public.business_expenses,
  public.insurance_contributions, public.blacklist
  FROM anon, authenticated, PUBLIC;

-- в) AI-память и внутренние очереди
REVOKE ALL ON public.conversation_memories, public.relationship_contexts,
  public.ai_learning_logs, public.ai_learning_profiles,
  public.image_processing_queue
  FROM anon, authenticated, PUBLIC;

-- г) служебная инфраструктура + внутренние данные цен (cost_snapshot!)
REVOKE ALL ON public.semaphores, public.maintenance_logs, public.media_files,
  public.product_price_history, public.product_price_audit
  FROM anon, authenticated, PUBLIC;

-- ============================================================================
-- 4. Финальный контроль: перечень public-таблиц без RLS, всё ещё читаемых
--    anon/authenticated (ожидалось: пусто)
-- ============================================================================
DO $$
DECLARE
  v_left text;
BEGIN
  SELECT string_agg(DISTINCT c.relname, ', ')
  INTO v_left
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) a ON true
  JOIN pg_roles r ON r.oid = a.grantee
  WHERE n.nspname = 'public' AND c.relkind = 'r'
    AND NOT c.relrowsecurity
    AND a.privilege_type = 'SELECT'
    AND r.rolname IN ('anon', 'authenticated', 'public');

  IF v_left IS NULL THEN
    RAISE NOTICE '0101: public-таблиц без RLS, читаемых anon/authenticated, не осталось — поверхность закрыта';
  ELSE
    RAISE WARNING '0101: остаются читаемыми без RLS: % — проверить осознанность', v_left;
  END IF;
END $$;
