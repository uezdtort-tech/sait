-- ============================================================================
-- 0100_trigger_aggregate_integrity.sql
--
-- Целостность агрегатов при DELETE/UPDATE в триггерах + жёсткое закрытие RPC.
--
-- КОНТЕКСТ (расследование исполняемых механизмов PG, 2026-12-07):
--   Четыре триггерные функции обращаются к NEW в событиях DELETE, где доступна
--   только OLD. На PostgreSQL 17 NEW в DELETE-триггере — NULL-композит известного
--   rowtype: обращение NEW.fk НЕ бросает ошибку, а возвращает NULL. В результате
--   `WHERE id = NEW.<fk>` не матчит ни одной строки, триггер «успешно» обновляет
--   0 строк и агрегат МОЛЧА протухает (тихая порча данных, не ошибка).
--   Эмпирическое подтверждение: scripts/db/probe-trigger-defects.mjs,
--   evidence: docs/evidence/db-triggers/ (все 4 PASS = дефект воспроизведён).
--
--   Затронутые контуры (файл:строка — исходные дефектные тела):
--     1. update_product_rating()            0002_marketplace.sql:550  — триггер
--        product_reviews_update_rating (AFTER INSERT OR UPDATE OR DELETE на
--        product_reviews) → products.rating_average / reviews_count.
--        Дополнительно: при UPDATE product_id (перенос отзыва между товарами)
--        агрегат СТАРОГО товара не пересчитывался вовсе.
--     2. update_tender_offers_count()       0007_tenders.sql:178 — триггер
--        tender_offers_update_count (AFTER INSERT OR DELETE) → tenders.offers_count.
--     3. update_tasting_participants()      0008_geo.sql:179 — триггер
--        tasting_bookings_update_count (AFTER INSERT OR UPDATE OR DELETE) →
--        tastings.current_participants (+ status full/scheduled).
--     4. update_inquiry_negotiations_count() 0004_cake_builder_chat.sql:542 —
--        триггер negotiations_update_inquiry_count (AFTER INSERT OR DELETE) →
--        inquiries.negotiations_count.
--
--   RPC auto_assign_confectioner(uuid, text) (0011:290): SECURITY DEFINER,
--   меняет orders.status = 'CONFIRMED'. Клиентских вызовов в src/ НЕТ (dead
--   code). Grants уже закрыты миграцией 0077 (:162-174); здесь — повторное
--   утверждение (defense-in-depth, idempotent no-op) для сред, где 0077 ещё
--   не применён, и фиксация решения по удалению за владельцем (см. worklog).
--
-- ПОЛИТИКА (соответствует 0077):
--   • Forward-only, недеструктивно: CREATE OR REPLACE + UPDATE-выравнивание
--     производных значений + REVOKE/GRANT. Ни одной DROP TABLE/COLUMN.
--   • Idempotent: повторный прогон файла — no-op.
--   • Reconciliation пересчитывает ТОЛЬКО производные величины из исходных
--     таблиц (снапшотов не трогает, исходные события не переписывает).
--   • Статусная логика дегустаций сохранена 1:1 с 0008; reconciliation статуса
--     — только монотонное scheduled→full, никакие ручные состояния
--     (cancelled/completed) не перезаписываются.
--
-- ПРИМЕНЕНИЕ: psql / Supabase SQL-editor; harness применяет после ревью.
--
-- ROLLBACK PLAN (вручную, при необходимости) — вернуть исходные тела функций:
--   CREATE OR REPLACE FUNCTION public.update_product_rating() RETURNS TRIGGER AS $$
--   BEGIN
--     UPDATE public.products SET
--       rating_average = (SELECT COALESCE(AVG(rating), 0) FROM public.product_reviews
--                         WHERE product_id = NEW.product_id AND status = 'approved'),
--       reviews_count  = (SELECT COUNT(*) FROM public.product_reviews
--                         WHERE product_id = NEW.product_id AND status = 'approved')
--     WHERE id = NEW.product_id;
--     RETURN NEW;
--   END;
--   $$ LANGUAGE plpgsql;
--   (и аналогично три остальных — тела см. в файлах-источниках выше;
--    повторное применение РОЛБЭКА вернёт дефект — делать только по решению
--    владельца и с последующим reconciliation).
-- ============================================================================

-- ============================================================================
-- 1. FIX 1/4: рейтинг товара — products.rating_average / reviews_count
--    (0002_marketplace.sql:550; триггер fires INSERT/UPDATE/DELETE)
--    Правки: DELETE → OLD; UPDATE с переносом → пересчёт обоих товаров.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.update_product_rating()
RETURNS TRIGGER AS $$
DECLARE
  v_product_id uuid;
  v_old_product_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_product_id := OLD.product_id;
  ELSE
    v_product_id := NEW.product_id;
    IF TG_OP = 'UPDATE' THEN
      v_old_product_id := OLD.product_id;
    END IF;
  END IF;

  UPDATE public.products SET
    rating_average = (
      SELECT COALESCE(AVG(rating), 0) FROM public.product_reviews
      WHERE product_id = v_product_id AND status = 'approved'
    ),
    reviews_count = (
      SELECT COUNT(*) FROM public.product_reviews
      WHERE product_id = v_product_id AND status = 'approved'
    )
  WHERE id = v_product_id;

  -- Перенос отзыва между товарами: агрегат старого товара тоже пересчитать.
  IF v_old_product_id IS NOT NULL AND v_old_product_id IS DISTINCT FROM v_product_id THEN
    UPDATE public.products SET
      rating_average = (
        SELECT COALESCE(AVG(rating), 0) FROM public.product_reviews
        WHERE product_id = v_old_product_id AND status = 'approved'
      ),
      reviews_count = (
        SELECT COUNT(*) FROM public.product_reviews
        WHERE product_id = v_old_product_id AND status = 'approved'
      )
    WHERE id = v_old_product_id;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- 2. FIX 2/4: счётчик предложений тендера — tenders.offers_count
--    (0007_tenders.sql:178; триггер fires INSERT/DELETE)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.update_tender_offers_count()
RETURNS TRIGGER AS $$
DECLARE
  v_tender_id uuid;
BEGIN
  v_tender_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.tender_id ELSE NEW.tender_id END;

  UPDATE public.tenders SET
    offers_count = (SELECT COUNT(*) FROM public.tender_offers WHERE tender_id = v_tender_id)
  WHERE id = v_tender_id;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- 3. FIX 3/4: участники дегустации — tastings.current_participants (+ status)
--    (0008_geo.sql:179; триггер fires INSERT/UPDATE/DELETE)
--    Статусная логика сохранена 1:1 с 0008 (полная → 'full', иначе 'scheduled').
-- ============================================================================
CREATE OR REPLACE FUNCTION public.update_tasting_participants()
RETURNS TRIGGER AS $$
DECLARE
  v_tasting_id uuid;
BEGIN
  v_tasting_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.tasting_id ELSE NEW.tasting_id END;

  UPDATE public.tastings SET
    current_participants = (
      SELECT COALESCE(SUM(participants_count), 0) FROM public.tasting_bookings
      WHERE tasting_id = v_tasting_id AND status IN ('pending', 'confirmed')
    ),
    status = CASE
      WHEN (SELECT COALESCE(SUM(participants_count), 0) FROM public.tasting_bookings
            WHERE tasting_id = v_tasting_id AND status IN ('pending', 'confirmed')) >= max_participants
      THEN 'full'
      ELSE 'scheduled'
    END
  WHERE id = v_tasting_id;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- 4. FIX 4/4: счётчик переговоров заявки — inquiries.negotiations_count
--    (0004_cake_builder_chat.sql:542; триггер fires INSERT/DELETE)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.update_inquiry_negotiations_count()
RETURNS TRIGGER AS $$
DECLARE
  v_inquiry_id uuid;
BEGIN
  v_inquiry_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.inquiry_id ELSE NEW.inquiry_id END;

  UPDATE public.inquiries SET
    negotiations_count = (
      SELECT COUNT(*) FROM public.negotiations WHERE inquiry_id = v_inquiry_id
    )
  WHERE id = v_inquiry_id;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- 5. Reconciliation: выравнивание производных величин по исходным таблицам.
--    За время жизни дефекта агрегаты могли протухнуть. Обновляем ТОЛЬКО строки
--    с расхождением (IS DISTINCT FROM) — иначе no-op. Idempotent.
--    Статусы дегустаций: только монотонный scheduled→full; ручные состояния
--    (cancelled/completed/...) не затрагиваются.
-- ============================================================================

-- 5a. Рейтинги товаров
UPDATE public.products p
SET
  rating_average = COALESCE((
    SELECT AVG(r.rating) FROM public.product_reviews r
    WHERE r.product_id = p.id AND r.status = 'approved'
  ), 0),
  reviews_count = (
    SELECT COUNT(*) FROM public.product_reviews r
    WHERE r.product_id = p.id AND r.status = 'approved'
  )
WHERE
  p.rating_average IS DISTINCT FROM COALESCE((
    SELECT AVG(r.rating) FROM public.product_reviews r
    WHERE r.product_id = p.id AND r.status = 'approved'
  ), 0)
  OR p.reviews_count IS DISTINCT FROM (
    SELECT COUNT(*) FROM public.product_reviews r
    WHERE r.product_id = p.id AND r.status = 'approved'
  );

-- 5b. Счётчик предложений тендеров
UPDATE public.tenders t
SET offers_count = (
  SELECT COUNT(*) FROM public.tender_offers o WHERE o.tender_id = t.id
)
WHERE t.offers_count IS DISTINCT FROM (
  SELECT COUNT(*) FROM public.tender_offers o WHERE o.tender_id = t.id
);

-- 5c. Участники дегустаций (числовой агрегат — из исходных броней)
UPDATE public.tastings t
SET current_participants = COALESCE((
  SELECT SUM(b.participants_count) FROM public.tasting_bookings b
  WHERE b.tasting_id = t.id AND b.status IN ('pending', 'confirmed')
), 0)
WHERE t.current_participants IS DISTINCT FROM COALESCE((
  SELECT SUM(b.participants_count) FROM public.tasting_bookings b
  WHERE b.tasting_id = t.id AND b.status IN ('pending', 'confirmed')
), 0);

-- 5c-bis. Статус дегустаций: только scheduled→full при заполнении (монотонно).
UPDATE public.tastings t
SET status = 'full'
WHERE t.status = 'scheduled'
  AND t.max_participants IS NOT NULL
  AND COALESCE((
    SELECT SUM(b.participants_count) FROM public.tasting_bookings b
    WHERE b.tasting_id = t.id AND b.status IN ('pending', 'confirmed')
  ), 0) >= t.max_participants;

-- 5d. Счётчик переговоров заявок
UPDATE public.inquiries i
SET negotiations_count = (
  SELECT COUNT(*) FROM public.negotiations n WHERE n.inquiry_id = i.id
)
WHERE i.negotiations_count IS DISTINCT FROM (
  SELECT COUNT(*) FROM public.negotiations n WHERE n.inquiry_id = i.id
);

-- ============================================================================
-- 6. auto_assign_confectioner: повторное утверждение закрытия (0077 defense-in-
--    depth). Idempotent no-op там, где 0077 уже применён. Удаление dead-code
--    функции — отдельное решение владельца (клиентских вызовов нет: src/ grep
--    auto_assign_confectioner → 0; проверено 2026-12-07).
--    ВНИМАНИЕ (0101): функция может быть УДАЛЕНА (dead code dropped) —
--    REVOKE без IF EXISTS в PG не существует, поэтому каждый оператор
--    обёрнут в проверку существования. Без гарда повторный прогон harness'ом
--    (db:setup/db:seed пересобирают все файлы) падал 42883.
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'auto_assign_confectioner'
  ) THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.auto_assign_confectioner(uuid, text) FROM PUBLIC';
    EXECUTE 'REVOKE ALL ON FUNCTION public.auto_assign_confectioner(uuid, text) FROM anon';
    EXECUTE 'REVOKE ALL ON FUNCTION public.auto_assign_confectioner(uuid, text) FROM authenticated';
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE 'GRANT EXECUTE ON FUNCTION public.auto_assign_confectioner(uuid, text) TO service_role';
    END IF;
    RAISE NOTICE '0100: auto_assign_confectioner — grants re-asserted';
  ELSE
    RAISE NOTICE '0100: auto_assign_confectioner отсутствует (удалена 0101) — закрытие не требуется';
  END IF;
END $$;

DO $$
DECLARE
  v_grantees text;
BEGIN
  SELECT string_agg(DISTINCT r.rolname, ', ')
  INTO v_grantees
  FROM pg_proc p,
       aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
  JOIN pg_roles r ON r.oid = a.grantee
  WHERE p.proname = 'auto_assign_confectioner'
    AND r.rolname IN ('anon', 'authenticated', 'public')
    AND a.privilege_type = 'EXECUTE';

  IF v_grantees IS NOT NULL THEN
    RAISE WARNING '0100: auto_assign_confectioner все ещё доступен ролям (%) — проверьте применение REVOKE выше', v_grantees;
  ELSE
    RAISE NOTICE '0100: auto_assign_confectioner закрыт для anon/authenticated/PUBLIC (EXECUTE только service_role)';
  END IF;
END $$;
