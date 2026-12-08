-- ============================================================================
-- 0104_inventory_reservations.sql — Резервирование сырья заказами и партиями
--
-- Требования редакции Z-INV (formулировка владельца):
--   1. Заказ и партия не должны резервировать одно сырьё дважды:
--      партия, привязанная к заказу, ПОГАШАЕТ резерв заказа при переходе
--      in_progress; самостоятельная партия (без заказа) получает собственный
--      резерв.
--   2. Списание погашает резерв ВНУТРИ действующих RPC (без обработчиков,
--      восстанавливающих контекст по журналу движений):
--        • apply_order_write_off_atomic   — гасит резерв заказа;
--        • apply_inventory_write_off_batch — гасит резерв партии, а при его
--          отсутствии — резерв связанного заказа.
--      Существующая идемпотентность и блокировка складских позиций сохранены.
--   3. Переходы партии защищаются на уровне БД: проверка «партия без
--      списания» перед completed и резервирование перед in_progress выполняются
--      В ТОЙ ЖЕ транзакции, что и смена статуса (transition_batch_status).
--
-- Матрица поведения (требуемая редакция):
--   Заказ → PREPARING          резерв по неизменяемому snapshot заказа
--                              (metadata.acceptance_snapshot; паритет валидации
--                              0081: структура, покрытие, нормативы, конвертация
--                              единиц) — apply_order_inventory_guard + резерв
--                              в той же транзакции, что и смена статуса.
--   Партия → in_progress       резерв по snapshot версии техкарты
--                              (recipe_production_card_versions.snapshot),
--                              привязанная партия гасит резерв заказа.
--   Недостаток сырья           ПОЛНЫЙ отказ перехода (RAISE), без частичного
--                              резерва (единый INSERT ... SELECT атомарен).
--   Повтор запроса             идемпотентный результат (активный резерв
--                              существует → replay; повтор перехода в тот же
--                              статус → replay).
--   Списание                   атомарное погашение резерва и уменьшение
--                              остатка внутри действующего RPC (шаг 6.5 / 3.5).
--   Отмена                     освобождение неиспользованного количества
--                              (заказ → CANCELLED; партия → cancelled; отмена
--                              партии без списания восстанавливает погашенный
--                              ею резерв заказа).
--   READY / завершение партии  проверка незакрытых производственных
--                              обязательств: READY запрещён при партии заказа
--                              в in_progress; completed партии запрещён при
--                              активном резерве партии (по умолчанию гасится
--                              списанием).
--   Повторное списание         запрет двойного расхода (реестр 0049: уникаль
--                              batch_id / (owner,order,signature); RPC
--                              «реестр-первым» — без изменений).
--   Параллельные заказы        блокировка строк склада FOR UPDATE в
--                              стабильном порядке (сортировка item_id) во
--                              ВСЕХ путях: резерв заказа, резерв партии,
--                              order-списание (0081 без изменений), batch-
--                              списание (0071 — цикл исправлен на сортировку).
--
-- Модель данных: inventory_reservations — АКТИВНЫЕ удержания сырья.
--   Держатель — ровно один: заказ (order_id) XOR партия (batch_id).
--   Доступность для нового резерва = quantity склада − Σ активных резервов
--   ДРУГИХ держателей (склад сам по себе не уменьшается резервом; резерв —
--   это обещание, списание — исполнение).
--
--   Статусы строк: active → released (отменено/замещено/освобождено) |
--                  consumed (погашено списанием).
--   superseded_by_batch_id — партия, погасившая резерв заказа (для
--   восстановления резерва при отмене партии БЕЗ списания).
--
-- Границы (честно задокументировано):
--   • Заказы БЕЗ acceptance_snapshot (легаси) резерва не создают — прежнее
--     поведение (переход разрешён, reserved=false, reason=no_snapshot).
--   • Нормы, не сопоставленные со складом (нет позиции / несовместимые
--     единицы), не резервируются — паритет 0081 (no_stock / unit_mismatch не
--     входят в expected). Обязательная норма партии на ЧУЖУЮ позицию склада —
--     fail-closed RAISE (партия, которую невозможно списать, не должна
--     начинаться).
--   • Опциональные нормы партии (is_optional) резервируются только при
--     достаточном остатке (недостаток опциональной нормы НЕ отказывает
--     переход); обязательные — строго.
--   • Гейт READY проверяет незакрытые партии заказа (in_progress) и
--     освобождает остаток резерва; жёсткая проверка «резерв полностью
--     погашен списанием» на READY НЕ вводится — списание в product-контуре
--     не является обязательным перед READY, остаток нормы сверх фактического
--     расхода легитимен (освобождается).
--   • Списание партии (ровно одно, RA.11.2) гасит ВЕСЬ активный резерв
--     партии: после единственного списания партия не потребляет больше
--     сырья, удержание не должно переживать расход (допуск 5% валидации не
--     оставляет «висящих» 5% резерва).
--
-- Идемпотентность: CREATE TABLE IF NOT EXISTS, индексы IF NOT EXISTS,
-- функции — CREATE OR REPLACE, политики/триггеры — DO-гварды. Повторный
-- прогон файла — no-op. Перенос данных: НЕТ (активных резервов до миграции
-- не существовало).
-- GRANT-дисциплина (SEC-10): EXECUTE только service_role (REVOKE PUBLIC).
--
-- ROLLBACK PLAN (выполняется вручную, порядок обратный применению):
--   REVOKE ALL ON FUNCTION ... FROM service_role; DROP FUNCTION ...;
--   DROP TRIGGER IF EXISTS trg_inventory_reservations_updated_at ON public.inventory_reservations;
--   DROP POLICY IF EXISTS inventory_reservations_select_own ON public.inventory_reservations;
--   ALTER TABLE public.inventory_reservations DISABLE ROW LEVEL SECURITY;
--   DROP TABLE IF EXISTS public.inventory_reservations;
--   (сами функции 0081/0071 откатываются к телам из своих миграций; строки
--    резервов при откате теряются — активные удержания исчезают, остатки
--    склада НЕ менялись резервами)
-- ============================================================================

-- ============================================================================
-- 1. Таблица inventory_reservations
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.inventory_reservations (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  -- Владелец склада (кондитер; паритет inventory_items.owner_id)
  owner_id              UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Держатель — ровно один (ck_inventory_reservations_holder):
  order_id              UUID REFERENCES public.orders(id) ON DELETE CASCADE,
  batch_id              UUID REFERENCES public.recipe_production_batches(id) ON DELETE CASCADE,
  inventory_item_id     UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  -- Удерживаемое количество в ЕДИНИЦАХ СКЛАДСКОЙ ПОЗИЦИИ (паритет списаний)
  reserved_qty          NUMERIC(14,6) NOT NULL CHECK (reserved_qty >= 0),
  -- active → released (освобождено) | consumed (погашено списанием)
  status                TEXT NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active','released','consumed')),
  -- Источник норматива: snapshot заказа | snapshot версии техкарты
  source                TEXT NOT NULL
                        CHECK (source IN ('order_snapshot','batch_snapshot')),
  -- Партия, погасившая резерв заказа (восстановление при отмене партии без списания)
  superseded_by_batch_id UUID REFERENCES public.recipe_production_batches(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  released_at           TIMESTAMPTZ,
  consumed_at           TIMESTAMPTZ,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_inventory_reservations_holder CHECK (
    (CASE WHEN order_id IS NOT NULL THEN 1 ELSE 0 END
   + CASE WHEN batch_id IS NOT NULL THEN 1 ELSE 0 END) = 1
  ),
  CONSTRAINT ck_inventory_reservations_supersede CHECK (
    superseded_by_batch_id IS NULL OR order_id IS NOT NULL
  )
);

COMMENT ON TABLE public.inventory_reservations IS
  'Z-INV/0104: активные удержания сырья заказами и партиями; доступность = quantity − Σ активных резервов других держателей; погашение — только внутри списаний 0081/0071';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'ck_inventory_reservations_holder'
       AND conrelid = 'public.inventory_reservations'::regclass
  ) THEN
    -- Таблица создана выше с inline-констрейнтами; гвард для rerun на случай
    -- частичного применения legacy-средствами
    ALTER TABLE public.inventory_reservations
      ADD CONSTRAINT ck_inventory_reservations_holder CHECK (
        (CASE WHEN order_id IS NOT NULL THEN 1 ELSE 0 END
       + CASE WHEN batch_id IS NOT NULL THEN 1 ELSE 0 END) = 1
      );
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL; -- 42710: уже существует (rerun)
END $$;

-- Ровно один АКТИВНЫЙ резерв на пару (держатель, позиция) — идемпотентность
-- резервов на уровне БД (повтор запроса не создаёт двойного удержания)
CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_reservations_order_item
  ON public.inventory_reservations (order_id, inventory_item_id)
  WHERE order_id IS NOT NULL AND status = 'active';

CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_reservations_batch_item
  ON public.inventory_reservations (batch_id, inventory_item_id)
  WHERE batch_id IS NOT NULL AND status = 'active';

-- Доступность: Σ активных удержаний позиции (в условиях блокировки строки
-- склада читается этим индексом)
CREATE INDEX IF NOT EXISTS idx_inventory_reservations_item_active
  ON public.inventory_reservations (inventory_item_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_inventory_reservations_order
  ON public.inventory_reservations (order_id);

CREATE INDEX IF NOT EXISTS idx_inventory_reservations_batch
  ON public.inventory_reservations (batch_id);

-- ============================================================================
-- 2. updated_at-триггер (общий хендлер handle_updated_at, 0001)
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'handle_updated_at') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger
       WHERE tgname = 'trg_inventory_reservations_updated_at'
         AND tgrelid = 'public.inventory_reservations'::regclass
         AND NOT tgisinternal
    ) THEN
      CREATE TRIGGER trg_inventory_reservations_updated_at
        BEFORE UPDATE ON public.inventory_reservations
        FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
    END IF;
  END IF;
END $$;

-- ============================================================================
-- 3. RLS (дисциплина 0071): SELECT owner/ADMIN; мутаций authenticated НЕТ —
--    только service_role / RPC
-- ============================================================================
ALTER TABLE public.inventory_reservations ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE tablename = 'inventory_reservations'
       AND policyname = 'inventory_reservations_select_own'
  ) THEN
    CREATE POLICY inventory_reservations_select_own ON public.inventory_reservations
      FOR SELECT TO authenticated
      USING (
        owner_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.user_roles ur
           WHERE ur.user_id = auth.uid()
             AND ur.role IN ('ADMIN','SUPER_ADMIN')
             AND ur.is_active
        )
      );
  END IF;
  -- Намеренно нет INSERT/UPDATE/DELETE политик: резервы создаются/гасятся
  -- только RPC (reserve_* / transition_batch_status / списания 0081/0071).
END $$;

-- ============================================================================
-- 4. reserve_order_inventory — резерв заказа по неизменяемому snapshot
--    Вызывается: apply_order_inventory_guard (движок lifecycle / PATCH orders)
--    в ТОЙ ЖЕ транзакции, что и смена статуса CONFIRMED → PREPARING.
--    Недостаток сырья ЛЮБОЙ позиции → RAISE → ПОЛНЫЙ откат (без частичного
--    резерва), статус заказа не меняется.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.reserve_order_inventory(
  p_order_id uuid,
  p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_order        public.orders;
  v_owner        uuid;                       -- владелец склада (COALESCE заказа, паритет 0081)
  v_meta         jsonb;
  v_snap         jsonb;
  v_pid          text;
  v_expected_map jsonb := '{}'::jsonb;       -- item_id → потребность (единицы склада)
  v_skipped      jsonb := '[]'::jsonb;       -- несопоставленные нормы (ноуты)
  v_snap_item    jsonb;
  v_ing          jsonb;
  v_norm_inv_id  text;
  v_inv_id       uuid;
  v_inv_unit     text;
  v_contrib      numeric;
  v_pair         record;
  v_inv          public.inventory_items;
  v_available    numeric;
  v_needed       numeric;
  v_existing     jsonb;
  v_items        jsonb;
BEGIN
  IF p_order_id IS NULL THEN
    RAISE EXCEPTION '[order_reserve] p_order_id обязателен';
  END IF;

  -- ── Шаг 1: блокировка строки заказа. Сериализация резерва и списаний
  --    заказа (0081 блокирует ту же строку) → один и тот же заказ не может
  --    резервировать и списывать параллельно. ──
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION '[order_reserve] not_found:%', p_order_id::text;
  END IF;
  v_owner := COALESCE(v_order.confectioner_id, p_actor_id);
  IF v_owner IS NULL THEN
    RAISE EXCEPTION '[order_reserve] owner_unresolvable:%', p_order_id::text;
  END IF;

  -- ── Шаг 2: идемпотентность — активный резерв уже существует → replay
  --    (повтор запроса возвращает тот же результат, двойное удержание
  --    исключено также частичным уникальным индексом). ──
  SELECT jsonb_agg(
           jsonb_build_object('inventory_item_id', r.inventory_item_id::text,
                              'quantity', r.reserved_qty)
           ORDER BY r.inventory_item_id
         )
    INTO v_existing
    FROM public.inventory_reservations r
   WHERE r.order_id = p_order_id AND r.status = 'active';
  IF v_existing IS NOT NULL THEN
    RETURN jsonb_build_object(
      'reserved', true, 'idempotent', true,
      'order_id', p_order_id::text, 'items', v_existing);
  END IF;

  -- ── Шаг 3: snapshot заказа. Отсутствует → легаси-поведение (резерва нет,
  --    переход разрешён). Структура/покрытие — паритет 0081 шага 3
  --    (fail-closed snapshot_invalid). ──
  IF v_order.status IS DISTINCT FROM 'CONFIRMED' THEN
    RETURN jsonb_build_object('reserved', false, 'idempotent', false,
      'order_id', p_order_id::text, 'reason', 'status_not_confirmable',
      'status', v_order.status::text);
  END IF;

  IF v_order.metadata IS NOT NULL AND jsonb_typeof(v_order.metadata) = 'object' THEN
    v_meta := v_order.metadata;
  END IF;
  IF v_meta IS NULL OR (v_meta -> 'acceptance_snapshot') IS NULL THEN
    RETURN jsonb_build_object('reserved', false, 'idempotent', false,
      'order_id', p_order_id::text, 'reason', 'no_snapshot');
  END IF;
  v_snap := v_meta -> 'acceptance_snapshot';

  IF jsonb_typeof(v_snap) <> 'object' THEN
    RAISE EXCEPTION '[order_reserve] snapshot_invalid:malformed';
  END IF;
  IF COALESCE((v_snap ->> 'schema_version')::int, -1) <> 1 THEN
    RAISE EXCEPTION '[order_reserve] snapshot_invalid:unknown_schema_version';
  END IF;
  IF COALESCE(btrim(COALESCE(v_snap ->> 'snapshot_id', '')), '') = ''
     OR COALESCE(btrim(COALESCE(v_snap ->> 'created_at', '')), '') = ''
     OR COALESCE(btrim(COALESCE(v_snap ->> 'source', '')), '') = ''
     OR v_snap -> 'items' IS NULL
     OR jsonb_typeof(v_snap -> 'items') <> 'array' THEN
    RAISE EXCEPTION '[order_reserve] snapshot_invalid:malformed';
  END IF;
  IF jsonb_array_length(v_snap -> 'items') = 0 THEN
    RAISE EXCEPTION '[order_reserve] snapshot_invalid:empty_items';
  END IF;

  FOR v_snap_item IN SELECT * FROM jsonb_array_elements(v_snap -> 'items') LOOP
    IF v_snap_item->>'product_id' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       OR jsonb_typeof(v_snap_item -> 'ingredients') <> 'array'
       OR COALESCE((v_snap_item ->> 'quantity')::numeric, 0) <= 0
       OR (v_snap_item ->> 'quantity')::numeric <> floor(COALESCE((v_snap_item ->> 'quantity')::numeric, 0)) THEN
      RAISE EXCEPTION '[order_reserve] snapshot_invalid:bad_item';
    END IF;
    FOR v_ing IN SELECT * FROM jsonb_array_elements(v_snap_item -> 'ingredients') LOOP
      IF COALESCE(btrim(COALESCE(v_ing ->> 'name', '')), '') = ''
         OR length(btrim(v_ing ->> 'name')) > 200
         OR COALESCE((v_ing ->> 'qty')::numeric, 0) <= 0
         OR COALESCE(btrim(COALESCE(v_ing ->> 'unit', '')), '') = ''
         OR (v_ing ->> 'inventory_item_id' IS NOT NULL
             AND v_ing ->> 'inventory_item_id' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN
        RAISE EXCEPTION '[order_reserve] snapshot_invalid:bad_ingredient';
      END IF;
    END LOOP;
  END LOOP;

  -- Покрытие: snapshot принадлежит ЭТОМУ заказу (паритет 0081 /
  -- validateSnapshotCoversOrder). Расхождение — fail-closed: норматив
  -- резерва, не соответствующий позициям заказа, удерживал бы не то сырьё.
  IF (
    SELECT count(DISTINCT item->>'product_id')
      FROM jsonb_array_elements(v_snap -> 'items') item
  ) <> (
    SELECT count(DISTINCT product_id::text)
      FROM public.order_items
     WHERE order_id = p_order_id AND product_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION '[order_reserve] snapshot_invalid:product_set_mismatch';
  END IF;
  FOR v_pid IN
    SELECT item->>'product_id'
      FROM jsonb_array_elements(v_snap -> 'items') item
     GROUP BY item->>'product_id'
  LOOP
    IF (
      SELECT COALESCE(SUM((item->>'quantity')::numeric), 0)
        FROM jsonb_array_elements(v_snap -> 'items') item
       WHERE item->>'product_id' = v_pid
    ) <> (
      SELECT COALESCE(SUM(oi.quantity), 0)
        FROM public.order_items oi
       WHERE oi.order_id = p_order_id AND oi.product_id::text = v_pid
    ) THEN
      RAISE EXCEPTION '[order_reserve] snapshot_invalid:quantity_mismatch:%', v_pid;
    END IF;
  END LOOP;

  -- ── Шаг 4: потребность по позициям склада (единицы склада), паритет
  --    0081 шага 4: Σ (норма × количество товара), конвертация norm.unit →
  --    inv.unit той же таблицей алиасов (inventory_unit_alias_info). ──
  FOR v_snap_item IN SELECT * FROM jsonb_array_elements(v_snap -> 'items') LOOP
    FOR v_ing IN SELECT * FROM jsonb_array_elements(v_snap_item -> 'ingredients') LOOP
      v_norm_inv_id := NULLIF(btrim(COALESCE(v_ing ->> 'inventory_item_id', '')), '');
      v_inv_id := NULL;
      v_inv_unit := NULL;
      IF v_norm_inv_id IS NOT NULL THEN
        SELECT id, unit INTO v_inv_id, v_inv_unit
          FROM public.inventory_items
         WHERE id = v_norm_inv_id::uuid
           AND owner_id = v_owner
           AND is_active;
      ELSE
        SELECT id, unit INTO v_inv_id, v_inv_unit
          FROM public.inventory_items
         WHERE owner_id = v_owner
           AND is_active
           AND lower(btrim(name)) = lower(btrim(v_ing ->> 'name'))
         LIMIT 1;
      END IF;
      IF v_inv_id IS NULL THEN
        v_skipped := v_skipped || jsonb_build_object(
          'name', v_ing ->> 'name', 'reason', 'no_inventory_item');
        CONTINUE;  -- позиции нет на складе — не резервируется (паритет 0081 no_stock)
      END IF;
      v_contrib := public.inventory_unit_convert_qty(
        (v_ing ->> 'qty')::numeric * (v_snap_item ->> 'quantity')::numeric,
        v_ing ->> 'unit',
        COALESCE(v_inv_unit, 'шт')
      );
      IF v_contrib IS NULL THEN
        v_skipped := v_skipped || jsonb_build_object(
          'inventory_item_id', v_inv_id::text, 'reason', 'unit_mismatch');
        CONTINUE;  -- единицы несоизмеримы — не резервируется (паритет 0081)
      END IF;
      v_expected_map := jsonb_set(
        v_expected_map,
        ARRAY[v_inv_id::text],
        to_jsonb(COALESCE((v_expected_map ->> v_inv_id::text)::numeric, 0) + v_contrib)
      );
    END LOOP;
  END LOOP;

  IF v_expected_map = '{}'::jsonb THEN
    RETURN jsonb_build_object('reserved', false, 'idempotent', false,
      'order_id', p_order_id::text, 'reason', 'nothing_matched',
      'skipped', v_skipped);
  END IF;

  -- ── Шаг 5: доступность. Блокировка складских строк FOR UPDATE в
  --    ОТСОРТИРОВАННОМ порядке item_id (анти-deadlock «параллельные заказы»).
  --    Доступность = quantity − Σ активных резервов ДРУГИХ держателей.
  --    Недостаток ЛЮБОЙ позиции → RAISE → полный откат (шаги 1-4 и любые
  --    изменения вызывающей транзакции, включая смену статуса заказа). ──
  FOR v_pair IN
    SELECT j.key AS item_key, (j.value::text)::numeric AS need_qty
      FROM jsonb_each(v_expected_map) j
     ORDER BY j.key
  LOOP
    v_inv_id := v_pair.item_key::uuid;
    v_needed := v_pair.need_qty;

    SELECT * INTO v_inv
      FROM public.inventory_items
     WHERE id = v_inv_id AND owner_id = v_owner AND is_active
     FOR UPDATE;
    IF NOT FOUND THEN
      v_skipped := v_skipped || jsonb_build_object(
        'inventory_item_id', v_inv_id::text, 'reason', 'item_unavailable');
      v_expected_map := v_expected_map - v_pair.item_key;
      CONTINUE;
    END IF;

    SELECT COALESCE(v_inv.quantity, 0) - COALESCE(SUM(r.reserved_qty), 0)
      INTO v_available
      FROM public.inventory_reservations r
     WHERE r.inventory_item_id = v_inv_id
       AND r.status = 'active'
       AND (r.order_id IS NULL OR r.order_id <> p_order_id);

    IF v_needed > v_available + 0.000001 THEN
      RAISE EXCEPTION '[order_reserve] insufficient:%:available:%:needed:%',
        v_inv_id::text,
        round(GREATEST(v_available, 0)::numeric, 3),
        round(v_needed::numeric, 3);
    END IF;
  END LOOP;

  IF v_expected_map = '{}'::jsonb THEN
    RETURN jsonb_build_object('reserved', false, 'idempotent', false,
      'order_id', p_order_id::text, 'reason', 'nothing_matched',
      'skipped', v_skipped);
  END IF;

  -- ── Шаг 6: вставка резерва ОДНИМ INSERT ... SELECT (атомарно; отказ любой
  --    позиции невозможен — проверки выполнены под блокировками). ──
  WITH ins AS (
    INSERT INTO public.inventory_reservations
      (owner_id, order_id, inventory_item_id, reserved_qty, status, source)
    SELECT v_owner, p_order_id, (j.key)::uuid, (j.value::text)::numeric,
           'active', 'order_snapshot'
      FROM jsonb_each(v_expected_map) j
    RETURNING inventory_item_id, reserved_qty
  )
  SELECT jsonb_agg(
           jsonb_build_object('inventory_item_id', inventory_item_id::text,
                              'quantity', reserved_qty)
           ORDER BY inventory_item_id
         )
    INTO v_items
    FROM ins;

  RETURN jsonb_build_object(
    'reserved', true, 'idempotent', false,
    'order_id', p_order_id::text,
    'items', v_items,
    'skipped', v_skipped);
END;
$$;

COMMENT ON FUNCTION public.reserve_order_inventory(uuid, uuid) IS
  'Z-INV/0104: резерв заказа по неизменяемому acceptance_snapshot; недостаток сырья любой позиции = полный отказ (RAISE); идемпотентный replay по активным строкам';

-- ============================================================================
-- 5. release_order_reservations — освобождение активных резервов заказа
--    (best-effort очистка осиротевших удержаний; идемпотентно)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.release_order_reservations(
  p_order_id uuid,
  p_reason   text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_released int := 0;
BEGIN
  IF p_order_id IS NULL THEN
    RAISE EXCEPTION '[order_release] p_order_id обязателен';
  END IF;

  UPDATE public.inventory_reservations
     SET status = 'released', released_at = now(), updated_at = now()
   WHERE order_id = p_order_id AND status = 'active';
  GET DIAGNOSTICS v_released = ROW_COUNT;

  RETURN jsonb_build_object('released', v_released, 'order_id', p_order_id::text,
    'reason', NULLIF(btrim(COALESCE(p_reason, '')), ''));
END;
$$;

COMMENT ON FUNCTION public.release_order_reservations(uuid, text) IS
  'Z-INV/0104: освобождение активных резервов заказа (идемпотентно); отмена/очистка осиротевших удержаний';

-- ============================================================================
-- 6. reserve_batch_inventory — резерв партии по snapshot версии техкарты
--    Привязанная к заказу партия ПОГАШАЕТ резерв заказа (замещение потребности
--    заказа потребностью партии — одно сырьё не удерживается дважды).
--    Списанная партия (ровно одно списание, RA.11.2) резерва не создаёт.
--    Недостаток обязательной нормы → RAISE → полный откат (включая погашение
--    резерва заказа, выполненное в шаге 4).
-- ============================================================================
CREATE OR REPLACE FUNCTION public.reserve_batch_inventory(
  p_batch_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_batch      public.recipe_production_batches;
  v_owner      uuid;
  v_version    public.recipe_production_card_versions;
  v_snapshot   jsonb;
  v_norm       jsonb;
  v_norm_id    uuid;
  v_inv_id     uuid;
  v_inv_unit   text;
  v_item_owner uuid;
  v_norm_unit  text;
  v_qpu        numeric;
  v_waste      numeric;
  v_need       numeric;
  v_prev       jsonb;
  v_expected   jsonb := '{}'::jsonb;   -- item_id → {qty, required}
  v_skipped    jsonb := '[]'::jsonb;
  v_pair       record;
  v_inv        public.inventory_items;
  v_available  numeric;
  v_needed     numeric;
  v_required   boolean;
  v_has_wo     boolean;
  v_extinguished int := 0;
  v_items      jsonb;
BEGIN
  IF p_batch_id IS NULL THEN
    RAISE EXCEPTION '[batch_reserve] p_batch_id обязателен';
  END IF;

  -- ── Шаг 1: блокировка строки партии (сериализация переходов/списаний/
  --    резервов партии; списание 0071 блокирует ту же строку) ──
  SELECT * INTO v_batch FROM public.recipe_production_batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION '[batch_reserve] not_found:%', p_batch_id::text;
  END IF;
  v_owner := v_batch.owner_id;

  -- ── Шаг 2: идемпотентность — активный резерв партии уже существует ──
  IF EXISTS (
    SELECT 1 FROM public.inventory_reservations
     WHERE batch_id = p_batch_id AND status = 'active'
  ) THEN
    SELECT jsonb_agg(
             jsonb_build_object('inventory_item_id', r.inventory_item_id::text,
                                'quantity', r.reserved_qty)
             ORDER BY r.inventory_item_id
           )
      INTO v_items
      FROM public.inventory_reservations r
     WHERE r.batch_id = p_batch_id AND r.status = 'active';
    RETURN jsonb_build_object(
      'reserved', true, 'idempotent', true,
      'batch_id', p_batch_id::text, 'items', v_items);
  END IF;

  -- ── Шаг 3: партия уже списана → резерв НЕ создаётся (сырьё израсходовано;
  --    создание удержания после расхода = двойной учёт). ──
  SELECT EXISTS (SELECT 1 FROM public.inventory_write_offs WHERE batch_id = p_batch_id)
    INTO v_has_wo;
  IF v_has_wo THEN
    RETURN jsonb_build_object('reserved', false, 'idempotent', false,
      'batch_id', p_batch_id::text, 'reason', 'already_written_off');
  END IF;

  -- ── Шаг 4: погашение резерва связанного заказа (потребность партии
  --    ЗАМЕЩАЕТ потребность заказа — «не резервировать одно сырьё дважды»).
  --    При недостатке сырья в шаге 7 RAISE откатывает и это погашение. ──
  IF v_batch.order_id IS NOT NULL THEN
    UPDATE public.inventory_reservations
       SET status = 'released',
           superseded_by_batch_id = p_batch_id,
           released_at = now(),
           updated_at = now()
     WHERE order_id = v_batch.order_id AND status = 'active';
    GET DIAGNOSTICS v_extinguished = ROW_COUNT;
  END IF;

  -- ── Шаг 5: потребность из НЕИЗМЕНЯЕМОГО снапшота card_version
  --    (норма = qty_per_unit × (1 + waste_pct/100) × planned_qty, конвертация
  --    norm.unit → inv.unit; паритет TS-валидации списания партии). ──
  SELECT * INTO v_version
    FROM public.recipe_production_card_versions
   WHERE id = v_batch.card_version_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION '[batch_reserve] card_version_not_found:%', v_batch.card_version_id::text;
  END IF;
  v_snapshot := v_version.snapshot;
  IF v_snapshot IS NULL OR jsonb_typeof(v_snapshot) <> 'object'
     OR v_snapshot -> 'ingredients' IS NULL
     OR jsonb_typeof(v_snapshot -> 'ingredients') <> 'array' THEN
    RAISE EXCEPTION '[batch_reserve] snapshot_invalid:%', v_batch.card_version_id::text;
  END IF;

  FOR v_norm IN SELECT * FROM jsonb_array_elements(v_snapshot -> 'ingredients') LOOP
    v_norm_id := NULLIF(btrim(COALESCE(v_norm ->> 'inventory_item_id', '')), '')::uuid;
    v_qpu := NULLIF(btrim(COALESCE(v_norm ->> 'qty_per_unit', '')), '')::numeric;
    IF v_norm_id IS NULL OR v_qpu IS NULL OR v_qpu <= 0 THEN
      CONTINUE;
    END IF;
    v_waste := LEAST(GREATEST(COALESCE((v_norm ->> 'waste_pct')::numeric, 0), 0), 100);
    v_norm_unit := COALESCE(v_norm ->> 'unit', 'шт');

    SELECT id, unit, owner_id INTO v_inv_id, v_inv_unit, v_item_owner
      FROM public.inventory_items
     WHERE id = v_norm_id AND is_active;
    IF NOT FOUND THEN
      v_skipped := v_skipped || jsonb_build_object(
        'inventory_item_id', v_norm_id::text, 'reason', 'no_inventory_item');
      CONTINUE;
    END IF;
    IF v_item_owner IS DISTINCT FROM v_owner THEN
      -- Чужая складская позиция в обязательной норме: списание такой партии
      -- заведомо невозможно (0071 forbidden_item) — fail-closed.
      RAISE EXCEPTION '[batch_reserve] forbidden_item:%', v_norm_id::text;
    END IF;

    v_need := public.inventory_unit_convert_qty(
      v_qpu * (1 + v_waste / 100.0) * v_batch.planned_qty,
      v_norm_unit,
      COALESCE(v_inv_unit, 'шт')
    );
    IF v_need IS NULL THEN
      v_skipped := v_skipped || jsonb_build_object(
        'inventory_item_id', v_inv_id::text, 'reason', 'unit_mismatch');
      CONTINUE;
    END IF;

    v_prev := v_expected -> v_inv_id::text;
    v_expected := jsonb_set(
      v_expected,
      ARRAY[v_inv_id::text],
      jsonb_build_object(
        'qty', COALESCE((v_prev ->> 'qty')::numeric, 0) + v_need,
        'required',
        COALESCE((v_prev ->> 'required')::boolean, false)
          OR (v_norm ->> 'is_optional') IS DISTINCT FROM 'true'
      )
    );
  END LOOP;

  -- ── Шаг 6: доступность (блокировка складских строк FOR UPDATE в
  --    отсортированном порядке item_id). Обязательная норма без остатка →
  --    RAISE (полный отказ); опциональная — пропускается. ──
  FOR v_pair IN
    SELECT j.key AS item_key, j.value AS spec
      FROM jsonb_each(v_expected) j
     ORDER BY j.key
  LOOP
    v_inv_id := v_pair.item_key::uuid;
    v_needed := COALESCE((v_pair.spec ->> 'qty')::numeric, 0);
    v_required := COALESCE((v_pair.spec ->> 'required')::boolean, true);

    SELECT * INTO v_inv
      FROM public.inventory_items
     WHERE id = v_inv_id AND owner_id = v_owner AND is_active
     FOR UPDATE;
    IF NOT FOUND THEN
      v_skipped := v_skipped || jsonb_build_object(
        'inventory_item_id', v_inv_id::text, 'reason', 'item_unavailable');
      v_expected := v_expected - v_pair.item_key;
      CONTINUE;
    END IF;

    SELECT COALESCE(v_inv.quantity, 0) - COALESCE(SUM(r.reserved_qty), 0)
      INTO v_available
      FROM public.inventory_reservations r
     WHERE r.inventory_item_id = v_inv_id
       AND r.status = 'active'
       AND (r.batch_id IS NULL OR r.batch_id <> p_batch_id);

    IF v_needed > v_available + 0.000001 THEN
      IF v_required THEN
        RAISE EXCEPTION '[batch_reserve] insufficient:%:available:%:needed:%',
          v_inv_id::text,
          round(GREATEST(v_available, 0)::numeric, 3),
          round(v_needed::numeric, 3);
      END IF;
      v_skipped := v_skipped || jsonb_build_object(
        'inventory_item_id', v_inv_id::text, 'reason', 'optional_insufficient');
      v_expected := v_expected - v_pair.item_key;
    END IF;
  END LOOP;

  IF v_expected = '{}'::jsonb THEN
    RETURN jsonb_build_object('reserved', false, 'idempotent', false,
      'batch_id', p_batch_id::text, 'reason', 'nothing_to_reserve',
      'extinguished_order_reservations', v_extinguished,
      'skipped', v_skipped);
  END IF;

  -- ── Шаг 7: вставка резерва партии ОДНИМ INSERT ... SELECT ──
  WITH ins AS (
    INSERT INTO public.inventory_reservations
      (owner_id, order_id, batch_id, inventory_item_id, reserved_qty, status, source)
    SELECT v_owner, NULL::uuid, p_batch_id, (j.key)::uuid,
           (j.value ->> 'qty')::numeric, 'active', 'batch_snapshot'
      FROM jsonb_each(v_expected) j
    RETURNING inventory_item_id, reserved_qty
  )
  SELECT jsonb_agg(
           jsonb_build_object('inventory_item_id', inventory_item_id::text,
                              'quantity', reserved_qty)
           ORDER BY inventory_item_id
         )
    INTO v_items
    FROM ins;

  RETURN jsonb_build_object(
    'reserved', true, 'idempotent', false,
    'batch_id', p_batch_id::text,
    'order_id', v_batch.order_id::text,
    'extinguished_order_reservations', v_extinguished,
    'items', v_items,
    'skipped', v_skipped);
END;
$$;

COMMENT ON FUNCTION public.reserve_batch_inventory(uuid) IS
  'Z-INV/0104: резерв партии по snapshot версии техкарты; партия с заказом гасит резерв заказа; недостаток обязательной нормы = полный отказ (RAISE)';

-- ============================================================================
-- 7. transition_batch_status — ТРАНЗАКЦИОННАЯ защита переходов партии (RB.15)
--    Проверка списания перед completed, резервирование при in_progress и
--    смена статуса выполняются В ОДНОЙ транзакции (устранение гонки
--    «проверка в API → отдельный UPDATE»). Возвращает состояние партии.
--    Повтор запроса в тот же статус — идемпотентный replay.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.transition_batch_status(
  p_batch_id uuid,
  p_actor_id uuid,
  p_target   text
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_batch     public.recipe_production_batches;
  v_updated   public.recipe_production_batches;
  v_allowed   text;
  v_has_wo    boolean;
  v_open_res  int := 0;
  v_reserve   jsonb := NULL;
  v_released  int := 0;
  v_restored  int := 0;
BEGIN
  IF p_batch_id IS NULL OR p_actor_id IS NULL THEN
    RAISE EXCEPTION '[batch_transition] p_batch_id и p_actor_id обязательны';
  END IF;
  IF p_target NOT IN ('in_progress', 'completed', 'cancelled') THEN
    RAISE EXCEPTION '[batch_transition] bad_target:%', COALESCE(p_target, 'NULL');
  END IF;

  -- ── Шаг 1: блокировка строки партии (сериализация переходов, списаний
  --    0071 и резервов 0104 этой партии) ──
  SELECT * INTO v_batch
    FROM public.recipe_production_batches
   WHERE id = p_batch_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION '[batch_transition] not_found:%', p_batch_id::text;
  END IF;

  -- ── Шаг 2: владение (RB.14): только владелец партии ──
  IF v_batch.owner_id IS DISTINCT FROM p_actor_id THEN
    RAISE EXCEPTION '[batch_transition] forbidden:%', p_batch_id::text;
  END IF;

  -- ── Шаг 3: повтор запроса в тот же статус → идемпотентный replay ──
  IF v_batch.status = p_target THEN
    RETURN jsonb_build_object(
      'idempotent', true,
      'batch', to_jsonb(v_batch),
      'transition', jsonb_build_object('from', v_batch.status::text, 'to', p_target));
  END IF;

  -- Матрица переходов RB.15 (запрещённые — RAISE; completed/cancelled —
  -- терминальные, из них выходов нет)
  v_allowed := CASE v_batch.status
    WHEN 'planned'     THEN 'in_progress,cancelled'
    WHEN 'in_progress' THEN 'completed,cancelled'
    ELSE '' END;
  IF NOT (',' || v_allowed || ',') LIKE ('%,' || p_target || ',%') THEN
    RAISE EXCEPTION '[batch_transition] invalid_transition:%->%', v_batch.status::text, p_target;
  END IF;

  -- ── Шаг 4: ветвления по целевому статусу ──
  IF p_target = 'in_progress' THEN
    -- Резерв по snapshot версии техкарты (замещает резерв заказа для
    -- привязанной партии). Недостаток сырья → RAISE → полный откат:
    -- статус ОСТАЁТСЯ planned (требование «полный отказ перехода»).
    -- Списанная партия (already_written_off) и партия без сопоставимых норм
    -- (nothing_to_reserve) переходят без резерва.
    v_reserve := public.reserve_batch_inventory(p_batch_id);

  ELSIF p_target = 'completed' THEN
    -- Гейт 1 (RB.15, перенесён из API в транзакцию): completed требует
    -- выполненного списания партии.
    SELECT EXISTS (SELECT 1 FROM public.inventory_write_offs WHERE batch_id = p_batch_id)
      INTO v_has_wo;
    IF NOT v_has_wo THEN
      RAISE EXCEPTION '[batch_transition] no_write_off:%', p_batch_id::text;
    END IF;
    -- Гейт 2 (Z-INV): незакрытых резервных обязательств быть не должно —
    -- списание партии гасит резерв целиком; активный резерв после списания
    -- означает аномальную последовательность → отказ завершения.
    SELECT count(*) INTO v_open_res
      FROM public.inventory_reservations
     WHERE batch_id = p_batch_id AND status = 'active';
    IF v_open_res > 0 THEN
      RAISE EXCEPTION '[batch_transition] open_reservation:%:%', p_batch_id::text, v_open_res;
    END IF;

  ELSE  -- cancelled
    -- Отмена: освобождение неиспользованного количества партии
    UPDATE public.inventory_reservations
       SET status = 'released', released_at = now(), updated_at = now()
     WHERE batch_id = p_batch_id AND status = 'active';
    GET DIAGNOSTICS v_released = ROW_COUNT;

    -- Партия отменена БЕЗ списания → сырьё заказу всё ещё нужно:
    -- восстановление погашённого этой партией резерва заказа (держатель
    -- возвращается заказу; суммарное удержание не растёт — удержание
    -- партии и восстановление заказа в одной транзакции).
    SELECT EXISTS (SELECT 1 FROM public.inventory_write_offs WHERE batch_id = p_batch_id)
      INTO v_has_wo;
    IF v_batch.order_id IS NOT NULL AND NOT v_has_wo THEN
      UPDATE public.inventory_reservations r
         SET status = 'active',
             superseded_by_batch_id = NULL,
             released_at = NULL,
             updated_at = now()
       WHERE r.superseded_by_batch_id = p_batch_id
         AND r.status = 'released'
         AND NOT EXISTS (
           SELECT 1 FROM public.inventory_reservations r2
            WHERE r2.order_id = r.order_id
              AND r2.inventory_item_id = r.inventory_item_id
              AND r2.status = 'active'
         );
      GET DIAGNOSTICS v_restored = ROW_COUNT;
    END IF;
  END IF;

  -- ── Шаг 5: смена статуса (строка заблокирована в шаге 1) ──
  UPDATE public.recipe_production_batches
     SET status = p_target
   WHERE id = p_batch_id
   RETURNING * INTO v_updated;

  RETURN jsonb_build_object(
    'idempotent', false,
    'batch', to_jsonb(v_updated),
    'transition', jsonb_build_object('from', v_batch.status::text, 'to', p_target),
    'reservation', v_reserve,
    'released_reservations', v_released,
    'restored_order_reservations', v_restored);
END;
$$;

COMMENT ON FUNCTION public.transition_batch_status(uuid, uuid, text) IS
  'Z-INV/0104: транзакционные переходы партии (RB.15) — резерв перед in_progress, гейт списания + отсутствие активного резерва перед completed, освобождение/восстановление при cancelled';

-- ============================================================================
-- 8. apply_order_inventory_guard — инвентаризационный гвард перехода заказа
--    Вызывается В транзакции перехода (движок lifecycle / PATCH orders):
--      PREPARING → резерв по snapshot (недостаток сырья = отказ перехода);
--      READY     → запрет при незакрытой партии заказа (in_progress) +
--                  освобождение остатка резерва;
--      CANCELLED → освобождение неиспользованного количества.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.apply_order_inventory_guard(
  p_order_id uuid,
  p_to       text,
  p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_result      jsonb;
  v_open_batch  uuid;
  v_released    int := 0;
BEGIN
  IF p_order_id IS NULL OR p_to IS NULL THEN
    RAISE EXCEPTION '[order_inventory_guard] p_order_id и p_to обязательны';
  END IF;

  IF p_to = 'PREPARING' THEN
    v_result := public.reserve_order_inventory(p_order_id, p_actor_id);
    RETURN jsonb_build_object('action', 'reserve', 'result', v_result);

  ELSIF p_to = 'READY' THEN
    -- Незакрытые производственные обязательства: партия заказа в производстве
    SELECT b.id INTO v_open_batch
      FROM public.recipe_production_batches b
     WHERE b.order_id = p_order_id
       AND b.status = 'in_progress'
     ORDER BY b.created_at
     LIMIT 1;
    IF v_open_batch IS NOT NULL THEN
      RAISE EXCEPTION '[order_inventory_guard] open_production_batch:%', v_open_batch::text;
    END IF;
    -- Остаток резерва (норма сверх фактического списания) освобождается
    UPDATE public.inventory_reservations
       SET status = 'released', released_at = now(), updated_at = now()
     WHERE order_id = p_order_id AND status = 'active';
    GET DIAGNOSTICS v_released = ROW_COUNT;
    RETURN jsonb_build_object('action', 'release_remaining', 'released', v_released);

  ELSIF p_to = 'CANCELLED' THEN
    UPDATE public.inventory_reservations
       SET status = 'released', released_at = now(), updated_at = now()
     WHERE order_id = p_order_id AND status = 'active';
    GET DIAGNOSTICS v_released = ROW_COUNT;
    RETURN jsonb_build_object('action', 'release', 'released', v_released);

  ELSE
    RETURN jsonb_build_object('action', 'none');
  END IF;
END;
$$;

COMMENT ON FUNCTION public.apply_order_inventory_guard(uuid, text, uuid) IS
  'Z-INV/0104: инвентаризационный гвард перехода заказа — резерв при PREPARING, проверка незакрытых партий + освобождение при READY, освобождение при CANCELLED';

-- ============================================================================
-- 9. apply_order_write_off_atomic — расширение 0081 (Z-INV требование 2):
--    ПОГАШЕНИЕ резерва заказа ВНУТРИ действующего RPC. Подпись, порядок
--    шагов, идемпотентность («реестр-первым») и блокировка строк заказа/
--    склада СОХРАНЕНЫ. Добавлен шаг 6.5: по фактически списанным позициям
--    (v_applied) уменьшается активный резерв заказа (достижение нуля →
--    consumed). Отдельный обработчик по журналу движений НЕ вводится.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.apply_order_write_off_atomic(
  p_owner_id        uuid,      -- актор (user.id): владелец реестровой строки, user_id движений, владелец склада по умолчанию
  p_order_id        uuid,      -- бизнес-ключ дедупликации/серилизации (обязателен)
  p_items           jsonb,     -- [{item_id, quantity}] в единицах складских позиций
  p_signature       text,      -- sha256 отсортированных "item_id:quantity" (считает СЕРВЕР)
  p_reason          text DEFAULT NULL,
  p_allow_overage   boolean DEFAULT false,
  p_actor_is_admin  boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_row          public.inventory_write_offs;
  v_existing     public.inventory_write_offs;
  v_order        public.orders;
  v_order_found  boolean := false;
  v_owner        uuid;                       -- владелец склада (confectioner_id ?? actor)
  v_meta         jsonb;
  v_snap         jsonb;
  v_mode         text := 'legacy';
  v_pid          text;
  v_expected_map jsonb := '{}'::jsonb;       -- item_id -> ожидаемый норматив (единицы склада)
  v_mismatch_map jsonb := '{}'::jsonb;       -- item_id -> true (норма не переводима в единицу склада)
  v_already_map  jsonb := '{}'::jsonb;       -- item_id -> уже списанное (реестр, БЕТ текущей строки)
  v_deviations   jsonb := '[]'::jsonb;
  v_snap_item    jsonb;
  v_ing          jsonb;
  v_reg_items    jsonb;
  v_elem         jsonb;
  v_norm_inv_id  text;
  v_inv_id       uuid;
  v_inv_unit     text;
  v_contrib      numeric;
  v_exp          numeric;
  v_remaining    numeric;
  v_item_id      uuid;
  v_qty          numeric;
  v_inv          public.inventory_items;
  v_new_qty      numeric;
  v_movement     uuid;
  v_applied      jsonb := '[]'::jsonb;
  v_failed       jsonb := '[]'::jsonb;
  v_first_kind   text := NULL;
  v_first_available numeric := 0;
  v_reason       text;
  v_overage      boolean := false;
BEGIN
  -- ── Валидация входа (никакого доверия клиенту; signature/order_id обязательны) ──
  IF p_owner_id IS NULL THEN
    RAISE EXCEPTION '[order_write_off] p_owner_id обязателен';
  END IF;
  IF p_order_id IS NULL THEN
    RAISE EXCEPTION '[order_write_off] p_order_id обязателен (order-путь)';
  END IF;
  IF p_signature IS NULL OR btrim(p_signature) = '' THEN
    RAISE EXCEPTION '[order_write_off] p_signature обязателен (sha256 отсортированного item_id:qty)';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION '[order_write_off] p_items — непустой массив [{item_id, quantity}]';
  END IF;
  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    IF v_elem->>'item_id' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       OR (v_elem->>'quantity')::numeric IS NULL
       OR COALESCE((v_elem->>'quantity')::numeric, 0) <= 0 THEN
      RAISE EXCEPTION '[order_write_off] bad_item:%', COALESCE(v_elem::text, 'null');
    END IF;
  END LOOP;

  -- ── Шаг 1: блокировка строки заказа. Все списания ОДНОГО заказа
  --    сериализуются здесь: кумулятивная проверка (шаг 4) выполняется ПОД
  --    блокировкой → гонка «оба прошли проверку до чужого коммита» невозможна.
  --    (0104: той же блокировкой сериализуется резерв заказа.) ──
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  v_order_found := FOUND;
  v_owner := COALESCE(v_order.confectioner_id, p_owner_id);

  -- ── Шаг 2: РЕЕСТР-ПЕРВЫМ (паттерн 0071). Конфликт ЛЮБОГО уникального ключа
  --    = повтор/гонка → replay сохранённого результата, движения НЕ пишутся.
  --    Дедупликация одинаковой сигнатуры теперь происходит ДО применения
  --    движений (раньше 23505 ловился ПОСЛЕ — двойное списание). ──
  INSERT INTO public.inventory_write_offs
    (owner_id, order_id, signature, items, result)
  VALUES
    (p_owner_id, p_order_id, p_signature, p_items, '{}'::jsonb)
  ON CONFLICT DO NOTHING
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    SELECT * INTO v_existing
      FROM public.inventory_write_offs w
     WHERE w.owner_id = p_owner_id
       AND w.order_id = p_order_id
       AND w.signature = p_signature
     ORDER BY created_at DESC
     LIMIT 1;
    IF v_existing.id IS NULL THEN
      RAISE EXCEPTION '[order_write_off] конфликт уникальности, но реестровая строка не найдена';
    END IF;
    RETURN jsonb_build_object(
      'idempotent', true,
      'duplicate', true,
      'order_id', p_order_id,
      'applied',  COALESCE(v_existing.result -> 'applied', '[]'::jsonb),
      'failed',   COALESCE(v_existing.result -> 'failed',  '[]'::jsonb)
    );
  END IF;

  -- ── Шаг 3: snapshot заказа (если есть) — структурная валидация, паритет
  --    readAcceptanceSnapshot (src/lib/ops/snapshot.ts): повреждённый —
  --    fail-closed RAISE snapshot_invalid. Отсутствие → легаси (mode legacy). ──
  IF v_order_found THEN
    IF v_order.metadata IS NOT NULL AND jsonb_typeof(v_order.metadata) = 'object' THEN
      v_meta := v_order.metadata;
    END IF;

    IF v_meta IS NOT NULL AND (v_meta -> 'acceptance_snapshot') IS NOT NULL THEN
      v_snap := v_meta -> 'acceptance_snapshot';

      IF jsonb_typeof(v_snap) <> 'object' THEN
        RAISE EXCEPTION '[order_write_off] snapshot_invalid:malformed';
      END IF;
      IF COALESCE((v_snap ->> 'schema_version')::int, -1) <> 1 THEN
        RAISE EXCEPTION '[order_write_off] snapshot_invalid:unknown_schema_version';
      END IF;
      IF COALESCE(btrim(COALESCE(v_snap ->> 'snapshot_id', '')), '') = ''
         OR COALESCE(btrim(COALESCE(v_snap ->> 'created_at', '')), '') = ''
         OR COALESCE(btrim(COALESCE(v_snap ->> 'source', '')), '') = ''
         OR v_snap -> 'items' IS NULL
         OR jsonb_typeof(v_snap -> 'items') <> 'array' THEN
        RAISE EXCEPTION '[order_write_off] snapshot_invalid:malformed';
      END IF;
      IF jsonb_array_length(v_snap -> 'items') = 0 THEN
        RAISE EXCEPTION '[order_write_off] snapshot_invalid:empty_items';
      END IF;

      FOR v_snap_item IN SELECT * FROM jsonb_array_elements(v_snap -> 'items') LOOP
        IF v_snap_item->>'product_id' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           OR jsonb_typeof(v_snap_item -> 'ingredients') <> 'array'
           OR COALESCE((v_snap_item ->> 'quantity')::numeric, 0) <= 0
           OR (v_snap_item ->> 'quantity')::numeric <> floor(COALESCE((v_snap_item ->> 'quantity')::numeric, 0)) THEN
          RAISE EXCEPTION '[order_write_off] snapshot_invalid:bad_item';
        END IF;
        FOR v_ing IN SELECT * FROM jsonb_array_elements(v_snap_item -> 'ingredients') LOOP
          IF COALESCE(btrim(COALESCE(v_ing ->> 'name', '')), '') = ''
             OR length(btrim(v_ing ->> 'name')) > 200
             OR COALESCE((v_ing ->> 'qty')::numeric, 0) <= 0
             OR COALESCE(btrim(COALESCE(v_ing ->> 'unit', '')), '') = ''
             OR (v_ing ->> 'inventory_item_id' IS NOT NULL
                 AND v_ing ->> 'inventory_item_id' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN
            RAISE EXCEPTION '[order_write_off] snapshot_invalid:bad_ingredient';
          END IF;
        END LOOP;
      END LOOP;
      v_mode := 'snapshot';

      -- Покрытие: snapshot принадлежит ЭТОМУ заказу (товары и количества),
      -- паритет validateSnapshotCoversOrder. Позиции order_items с
      -- product_id NULL не проверяются.
      IF (
        SELECT count(DISTINCT item->>'product_id')
          FROM jsonb_array_elements(v_snap -> 'items') item
      ) <> (
        SELECT count(DISTINCT product_id::text)
          FROM public.order_items
         WHERE order_id = p_order_id AND product_id IS NOT NULL
      ) THEN
        RAISE EXCEPTION '[order_write_off] snapshot_invalid:product_set_mismatch';
      END IF;
      FOR v_pid IN
        SELECT item->>'product_id'
          FROM jsonb_array_elements(v_snap -> 'items') item
         GROUP BY item->>'product_id'
      LOOP
        IF (
          SELECT COALESCE(SUM((item->>'quantity')::numeric), 0)
            FROM jsonb_array_elements(v_snap -> 'items') item
           WHERE item->>'product_id' = v_pid
        ) <> (
          SELECT COALESCE(SUM(oi.quantity), 0)
            FROM public.order_items oi
           WHERE oi.order_id = p_order_id AND oi.product_id::text = v_pid
        ) THEN
          RAISE EXCEPTION '[order_write_off] snapshot_invalid:quantity_mismatch:%', v_pid;
        END IF;
      END LOOP;

      -- ── Шаг 4: ожидаемый норматив по позициям склада (единицы склада),
      --    паритет write-off-validation.ts §4: Σ (норма × количество товара),
      --    конвертация norm.unit → inv.unit той же таблицей алиасов. ──
      FOR v_snap_item IN SELECT * FROM jsonb_array_elements(v_snap -> 'items') LOOP
        FOR v_ing IN SELECT * FROM jsonb_array_elements(v_snap_item -> 'ingredients') LOOP
          v_norm_inv_id := NULLIF(btrim(COALESCE(v_ing ->> 'inventory_item_id', '')), '');
          v_inv_id := NULL;
          v_inv_unit := NULL;
          IF v_norm_inv_id IS NOT NULL THEN
            SELECT id, unit INTO v_inv_id, v_inv_unit
              FROM public.inventory_items
             WHERE id = v_norm_inv_id::uuid
               AND owner_id = v_owner
               AND is_active;
          ELSE
            SELECT id, unit INTO v_inv_id, v_inv_unit
              FROM public.inventory_items
             WHERE owner_id = v_owner
               AND is_active
               AND lower(btrim(name)) = lower(btrim(v_ing ->> 'name'))
             LIMIT 1;
          END IF;
          IF v_inv_id IS NULL THEN
            CONTINUE;  -- позиции нет на складе — в expected не входит (no_stock)
          END IF;
          v_contrib := public.inventory_unit_convert_qty(
            (v_ing ->> 'qty')::numeric * (v_snap_item ->> 'quantity')::numeric,
            v_ing ->> 'unit',
            COALESCE(v_inv_unit, 'шт')
          );
          IF v_contrib IS NULL THEN
            v_mismatch_map := v_mismatch_map || jsonb_build_object(v_inv_id::text, true);
          ELSE
            v_expected_map := jsonb_set(
              v_expected_map,
              ARRAY[v_inv_id::text],
              to_jsonb(COALESCE((v_expected_map ->> v_inv_id::text)::numeric, 0) + v_contrib)
            );
          END IF;
        END LOOP;
      END LOOP;

      -- Уже списанное по этому заказу (реестр 0049; quantities в единицах
      -- склада). Свою свежевставленную строку (шаг 2) ИСКЛЮЧАЕМ — паритет
      -- с прежней TS-валидацией (она читала реестр до вставки своей строки).
      FOR v_reg_items IN
        SELECT w.items
          FROM public.inventory_write_offs w
         WHERE w.owner_id = p_owner_id
           AND w.order_id = p_order_id
           AND w.id <> v_row.id
      LOOP
        IF v_reg_items IS NULL OR jsonb_typeof(v_reg_items) <> 'array' THEN
          CONTINUE;
        END IF;
        FOR v_elem IN SELECT * FROM jsonb_array_elements(v_reg_items) LOOP
          IF COALESCE((v_elem ->> 'quantity')::numeric, 0) > 0 THEN
            v_already_map := jsonb_set(
              v_already_map,
              ARRAY[COALESCE(v_elem ->> 'item_id', '')],
              to_jsonb(
                COALESCE((v_already_map ->> COALESCE(v_elem ->> 'item_id', ''))::numeric, 0)
                + (v_elem ->> 'quantity')::numeric
              )
            );
          END IF;
        END LOOP;
      END LOOP;

      -- ── Шаг 5: проверка переданных позиций против норматива
      --    (not_in_snapshot / unit_mismatch / overage; допуск 1e-6 —
      --    погрешность округления round6, не бизнес-допуск). ──
      FOR v_elem IN SELECT * FROM jsonb_array_elements(p_items) LOOP
        v_item_id := (v_elem ->> 'item_id')::uuid;
        v_qty := (v_elem ->> 'quantity')::numeric;
        IF v_mismatch_map ? v_item_id::text THEN
          v_deviations := v_deviations || jsonb_build_object(
            'item_id', v_item_id::text, 'kind', 'unit_mismatch',
            'expected_remaining', NULL::numeric, 'got', v_qty);
        ELSIF NOT v_expected_map ? v_item_id::text THEN
          v_deviations := v_deviations || jsonb_build_object(
            'item_id', v_item_id::text, 'kind', 'not_in_snapshot',
            'expected_remaining', NULL::numeric, 'got', v_qty);
        ELSE
          v_exp := (v_expected_map ->> v_item_id::text)::numeric;
          v_remaining := v_exp - COALESCE((v_already_map ->> v_item_id::text)::numeric, 0);
          IF v_qty > v_remaining + 0.000001 THEN
            v_deviations := v_deviations || jsonb_build_object(
              'item_id', v_item_id::text, 'kind', 'overage',
              'expected_remaining', GREATEST(0, round(v_remaining * 1000000) / 1000000),
              'got', v_qty);
          END IF;
        END IF;
      END LOOP;

      IF jsonb_array_length(v_deviations) > 0 THEN
        IF p_allow_overage IS NOT TRUE THEN
          RAISE EXCEPTION '[order_write_off] snapshot_mismatch:%', v_deviations::text;
        END IF;
        v_overage := true;  -- ручная корректировка: причина помечается ниже
      END IF;
    END IF;
  END IF;

  -- ── Шаг 6: применение движений. Блокировка позиций FOR UPDATE В
  --    ОТСОРТИРОВАННОМ порядке item_id (анти-deadlock между параллельными
  --    списаниями, резервами 0104 и одиночными движениями 0048); guard
  --    «остаток ≥ 0»; UPDATE остатка + INSERT движения — семантика 0048
  --    на каждую позицию. Частичный успех разрешён (applied+failed); полный
  --    провал → RAISE. ──
  v_reason := NULLIF(btrim(COALESCE(p_reason, '')), '');
  IF v_overage THEN
    v_reason := COALESCE(v_reason, '') || ' (превышение норматива snapshot подтверждено оператором)';
  END IF;

  FOR v_elem IN
    SELECT * FROM jsonb_array_elements(p_items) AS e(elem)
     ORDER BY elem ->> 'item_id'
  LOOP
    v_item_id := (v_elem ->> 'item_id')::uuid;
    v_qty := (v_elem ->> 'quantity')::numeric;

    SELECT * INTO v_inv
      FROM public.inventory_items
     WHERE id = v_item_id
     FOR UPDATE;

    IF NOT FOUND THEN
      v_failed := v_failed || jsonb_build_object('item_id', v_item_id::text, 'error', 'Позиция не найдена');
      IF v_first_kind IS NULL THEN v_first_kind := 'not_found'; END IF;
      CONTINUE;
    END IF;

    IF v_inv.owner_id IS DISTINCT FROM p_owner_id AND p_actor_is_admin IS NOT TRUE THEN
      v_failed := v_failed || jsonb_build_object('item_id', v_item_id::text, 'error', 'Нет доступа к этой позиции склада');
      IF v_first_kind IS NULL THEN v_first_kind := 'forbidden'; END IF;
      CONTINUE;
    END IF;

    v_new_qty := COALESCE(v_inv.quantity, 0) - v_qty;
    IF v_new_qty < 0 THEN
      v_failed := v_failed || jsonb_build_object(
        'item_id', v_item_id::text,
        'error', 'Недостаточно на складе: доступно ' || COALESCE(v_inv.quantity, 0)::text);
      IF v_first_kind IS NULL THEN
        v_first_kind := 'insufficient';
        v_first_available := COALESCE(v_inv.quantity, 0);
      END IF;
      CONTINUE;
    END IF;

    UPDATE public.inventory_items
       SET quantity = v_new_qty,
           updated_at = now()
     WHERE id = v_item_id;

    INSERT INTO public.inventory_movements
      (item_id, user_id, type, quantity, reason, order_id)
    VALUES
      (v_item_id, p_owner_id, 'OUT', v_qty, v_reason, p_order_id)
    RETURNING id INTO v_movement;

    v_applied := v_applied || jsonb_build_object(
      'item_id',     v_item_id::text,
      'item_name',   v_inv.name,
      'movement_id', v_movement::text,
      'quantity',    v_qty,
      'remaining',   v_new_qty,
      'unit',        v_inv.unit
    );
  END LOOP;

  -- Ни одна позиция не списана → ошибка первой причины, ПОЛНЫЙ откат
  -- (движений нет, реестровая строка шага 2 откачена — паритет route).
  IF v_first_kind IS NOT NULL AND jsonb_array_length(v_applied) = 0 THEN
    IF v_first_kind = 'insufficient' THEN
      RAISE EXCEPTION '[order_write_off] apply_failed:insufficient:%', v_first_available::text;
    ELSIF v_first_kind = 'forbidden' THEN
      RAISE EXCEPTION '[order_write_off] apply_failed:forbidden';
    ELSE
      RAISE EXCEPTION '[order_write_off] apply_failed:not_found';
    END IF;
  END IF;

  -- ── Шаг 6.5 (Z-INV/0104): ПОГАШЕНИЕ резерва заказа ВНУТРИ списания.
  --    По каждой ФАКТИЧЕСКИ списанной позиции уменьшается активный резерв
  --    заказа (количественное погашение; ноль → consumed). Резерв партии не
  --    затрагивается (его гасит только списание партии — 0071/шаг 3.5).
  --    Резерв, погашённый партией (status=released), не трогается —
  --    условие status='active'. ──
  IF jsonb_array_length(v_applied) > 0 THEN
    FOR v_elem IN SELECT * FROM jsonb_array_elements(v_applied) LOOP
      v_item_id := (v_elem ->> 'item_id')::uuid;
      v_qty := (v_elem ->> 'quantity')::numeric;

      UPDATE public.inventory_reservations
         SET reserved_qty = GREATEST(reserved_qty - v_qty, 0),
             status = CASE WHEN reserved_qty - v_qty <= 0 THEN 'consumed' ELSE status END,
             consumed_at = CASE WHEN reserved_qty - v_qty <= 0 THEN now() ELSE consumed_at END,
             updated_at = now()
       WHERE order_id = p_order_id
         AND inventory_item_id = v_item_id
         AND status = 'active';
    END LOOP;
  END IF;

  -- ── Шаг 7: успех — фиксируем результат в реестре и возвращаем ──
  UPDATE public.inventory_write_offs
     SET result = jsonb_build_object('applied', v_applied, 'failed', v_failed)
   WHERE id = v_row.id;

  RETURN jsonb_build_object(
    'applied',   v_applied,
    'failed',    v_failed,
    'order_id',  p_order_id,
    'validation_mode', v_mode,
    'overage_confirmed', v_overage,
    'idempotent', false
  );
END;
$$;

COMMENT ON FUNCTION public.apply_order_write_off_atomic(uuid, uuid, jsonb, text, text, boolean, boolean) IS
  'Z-v32/ZV31-002 + Z-INV/0104: атомарное кумулятивное order-списание с ПОГАШЕНИЕМ резерва заказа в той же транзакции; FOR UPDATE заказа + реестр-первым + перепроверка snapshot';

-- ============================================================================
-- 10. apply_inventory_write_off_batch — расширение 0071 (Z-INV требования 1-2):
--     1) блокировка строки ПАРТИИ (когда p_batch_id задан) ДО реестра —
--        сериализация «списание партии ↔ переход/резерв партии»;
--     2) блокировка складских позиций FOR UPDATE В ОТСОРТИРОВАННОМ порядке
--        item_id (прежде цикл шёл в порядке входного массива — нарушение
--        стабильного порядка блокировок «параллельные заказы»);
--     3) шаг 3.5: ПОГАШЕНИЕ резерва ВНУТРИ RPC — активный резерв партии
--        гасится ЦЕЛИКОМ после успешного списания (списание партии ровно
--        одно, партия больше не потребляет сырье; допуск 5% валидации не
--        оставляет висящих 5% удержания); при ОТСУТСТВИИ резерва партии
--        (списание в planned) количественно гасится резерв связанного заказа.
--     Подпись, «реестр-первым», идемпотентный replay, RAISE-сообщения
--     сохранены (маршрут /api/inventory/write-off contract не меняется).
-- ============================================================================
CREATE OR REPLACE FUNCTION public.apply_inventory_write_off_batch(
  p_owner_id       uuid,
  p_items          jsonb,      -- [{item_id, quantity, unit?}]
  p_order_id       uuid DEFAULT NULL,
  p_batch_id       uuid DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_signature      text DEFAULT NULL  -- sha256 отсортированного "item_id:qty"; вычисляет СЕРВЕР
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_row       public.inventory_write_offs;
  v_existing  public.inventory_write_offs;
  v_elem      jsonb;
  v_item_id   uuid;
  v_qty       numeric;
  v_unit      text;
  v_inv       public.inventory_items;
  v_new_qty   numeric;
  v_movement  uuid;
  v_applied   jsonb := '[]'::jsonb;
BEGIN
  -- ── Валидация входа (никакого доверия клиенту; signature обязателен) ──
  IF p_owner_id IS NULL THEN
    RAISE EXCEPTION '[write_off_batch] p_owner_id обязателен';
  END IF;
  IF p_signature IS NULL OR btrim(p_signature) = '' THEN
    RAISE EXCEPTION '[write_off_batch] p_signature обязателен (sha256 отсортированного item_id:qty)';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION '[write_off_batch] p_items — непустой массив [{item_id, quantity, unit?}]';
  END IF;
  IF p_order_id IS NULL AND p_batch_id IS NULL AND COALESCE(p_idempotency_key, '') = '' THEN
    RAISE EXCEPTION '[write_off_batch] требуется business-ключ: p_order_id, p_batch_id или p_idempotency_key';
  END IF;

  -- ── Шаг 0 (Z-INV/0104): блокировка строки ПАРТИИ — сериализация с
  --    переходами партии (transition_batch_status) и её резервированием
  --    (reserve_batch_inventory блокирует ту же строку). Гонка «резерв
  --    проверил остаток до чужого списания» исключена. Партии может не быть
  --    (RPC используется и как order/ключ-путь) → лёгкий guard. ──
  IF p_batch_id IS NOT NULL THEN
    PERFORM 1 FROM public.recipe_production_batches WHERE id = p_batch_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION '[write_off_batch] batch_not_found:%', p_batch_id::text;
    END IF;
  END IF;

  -- ── Шаг 1: РЕЕСТР-ПЕРВЫМ. ON CONFLICT DO WITHOUT target: конфликт ЛЮБОГО
  --    уникального ключа ((owner,order,signature) | batch_id | idempotency_key)
  --    означает повтор/гонку → replay. ──
  INSERT INTO public.inventory_write_offs
    (owner_id, order_id, batch_id, idempotency_key, signature, items, result)
  VALUES
    (p_owner_id, p_order_id, p_batch_id, NULLIF(btrim(COALESCE(p_idempotency_key, '')), ''),
     p_signature, p_items, '{}'::jsonb)
  ON CONFLICT DO NOTHING
  RETURNING * INTO v_row;

  -- ── Шаг 2: конфликт → идемпотентный replay, движения НЕ применяются ──
  IF v_row.id IS NULL THEN
    SELECT * INTO v_existing
      FROM public.inventory_write_offs w
     WHERE (p_batch_id IS NOT NULL AND w.batch_id = p_batch_id)
        OR (p_batch_id IS NULL AND p_order_id IS NOT NULL
            AND w.owner_id = p_owner_id AND w.order_id = p_order_id
            AND w.signature = p_signature)
        OR (p_batch_id IS NULL AND p_order_id IS NULL
            AND NULLIF(btrim(COALESCE(p_idempotency_key, '')), '') IS NOT NULL
            AND w.idempotency_key = NULLIF(btrim(COALESCE(p_idempotency_key, '')), ''))
     ORDER BY created_at DESC
     LIMIT 1;

    IF v_existing.id IS NULL THEN
      RAISE EXCEPTION '[write_off_batch] конфликт уникальности, но реестровая строка не найдена — проверьте ключи';
    END IF;

    RETURN jsonb_build_object(
      'idempotent', true,
      'write_off_id', v_existing.id,
      'result', COALESCE(v_existing.result, '{}'::jsonb)
    );
  END IF;

  -- ── Шаг 3: применение движений (семантика 0048: FOR UPDATE → guard →
  --    UPDATE quantity → INSERT movement). RAISE на любой ошибке позиции
  --    откатывает ВСЁ (включая реестровую строку шага 1).
  --    Z-INV/0104: блокировка складских строк в ОТСОРТИРОВАННОМ порядке
  --    item_id (анти-deadlock с резервами 0104 и списаниями 0081/0048). ──
  FOR v_elem IN
    SELECT * FROM jsonb_array_elements(p_items) AS e(elem)
     ORDER BY elem ->> 'item_id'
  LOOP
    v_item_id := NULLIF(btrim(COALESCE(v_elem->>'item_id', '')), '')::uuid;
    v_qty     := NULLIF(btrim(COALESCE(v_elem->>'quantity', '')), '')::numeric;
    v_unit    := NULLIF(btrim(COALESCE(v_elem->>'unit', '')), '');

    IF v_item_id IS NULL OR v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION '[write_off_batch] bad_item: %', v_elem::text;
    END IF;

    SELECT * INTO v_inv
      FROM public.inventory_items
     WHERE id = v_item_id
     FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION '[write_off_batch] not_found:%', v_item_id;
    END IF;

    IF v_inv.owner_id IS DISTINCT FROM p_owner_id THEN
      RAISE EXCEPTION '[write_off_batch] forbidden_item:%', v_item_id;
    END IF;

    IF v_unit IS NOT NULL AND v_inv.unit IS NOT NULL
       AND lower(v_inv.unit) <> lower(v_unit) THEN
      RAISE EXCEPTION '[write_off_batch] unit_mismatch:%', v_item_id;
    END IF;

    v_new_qty := COALESCE(v_inv.quantity, 0) - v_qty;
    IF v_new_qty < 0 THEN
      RAISE EXCEPTION '[write_off_batch] insufficient:%', v_item_id;
    END IF;

    UPDATE public.inventory_items
       SET quantity = v_new_qty,
           updated_at = now()
     WHERE id = v_item_id;

    INSERT INTO public.inventory_movements
      (item_id, user_id, type, quantity, reason, order_id)
    VALUES
      (v_item_id, p_owner_id, 'OUT', v_qty,
       CASE WHEN p_batch_id IS NOT NULL THEN 'batch write-off' ELSE 'order write-off' END,
       p_order_id)
    RETURNING id INTO v_movement;

    v_applied := v_applied || jsonb_build_object(
      'item_id',     v_item_id,
      'movement_id', v_movement,
      'quantity',    v_qty,
      'new_qty',     v_new_qty
    );
  END LOOP;

  -- ── Шаг 3.5 (Z-INV/0104): ПОГАШЕНИЕ резерва ВНУТРИ списания.
  --    (а) Активный резерв ПАРТИИ гасится ЦЕЛИКОМ: списание партии ровно
  --        одно (уникальность batch_id), после него партия не потребляет
  --        сырье — удержание не должно переживать расход.
  --    (б) Резерва партии нет (списание выполнено в planned, до перехода
  --        in_progress) → количественно гасится резерв СВЯЗАННОГО заказа по
  --        списанным позициям (ноль → consumed). ──
  IF jsonb_array_length(v_applied) > 0 THEN
    FOR v_elem IN SELECT * FROM jsonb_array_elements(v_applied) LOOP
      v_item_id := (v_elem ->> 'item_id')::uuid;
      v_qty := (v_elem ->> 'quantity')::numeric;

      UPDATE public.inventory_reservations
         SET status = 'consumed', consumed_at = now(), updated_at = now()
       WHERE p_batch_id IS NOT NULL
         AND batch_id = p_batch_id
         AND inventory_item_id = v_item_id
         AND status = 'active';

      IF (p_batch_id IS NOT NULL AND NOT FOUND) OR p_batch_id IS NULL THEN
        IF p_order_id IS NOT NULL THEN
          UPDATE public.inventory_reservations
             SET reserved_qty = GREATEST(reserved_qty - v_qty, 0),
                 status = CASE WHEN reserved_qty - v_qty <= 0 THEN 'consumed' ELSE status END,
                 consumed_at = CASE WHEN reserved_qty - v_qty <= 0 THEN now() ELSE consumed_at END,
                 updated_at = now()
           WHERE order_id = p_order_id
             AND inventory_item_id = v_item_id
             AND status = 'active';
        END IF;
      END IF;
    END LOOP;
  END IF;

  -- ── Шаг 4: успех — фиксируем результат в реестре и возвращаем ──
  UPDATE public.inventory_write_offs
     SET result = jsonb_build_object('applied', v_applied, 'applied_at', now())
   WHERE id = v_row.id;

  RETURN jsonb_build_object(
    'idempotent', false,
    'write_off_id', v_row.id,
    'result', jsonb_build_object('applied', v_applied, 'applied_at', now())
  );
END;
$$;

COMMENT ON FUNCTION public.apply_inventory_write_off_batch(uuid, jsonb, uuid, uuid, text, text) IS
  'RECIPE-02/РЕШ-7 + Z-INV/0104: атомарное идемпотентное списание партии/заказа с ПОГАШЕНИЕМ резерва партии либо связанного заказа; реестр-первым; блокировка партии и складских строк в стабильном порядке';

-- ============================================================================
-- 11. GRANT-дисциплина (SEC-10): EXECUTE — только service_role
-- ============================================================================
REVOKE ALL ON FUNCTION public.reserve_order_inventory(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reserve_order_inventory(uuid, uuid) FROM anon;
REVOKE ALL ON FUNCTION public.reserve_order_inventory(uuid, uuid) FROM authenticated;
REVOKE ALL ON FUNCTION public.release_order_reservations(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.release_order_reservations(uuid, text) FROM anon;
REVOKE ALL ON FUNCTION public.release_order_reservations(uuid, text) FROM authenticated;
REVOKE ALL ON FUNCTION public.reserve_batch_inventory(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reserve_batch_inventory(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.reserve_batch_inventory(uuid) FROM authenticated;
REVOKE ALL ON FUNCTION public.transition_batch_status(uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.transition_batch_status(uuid, uuid, text) FROM anon;
REVOKE ALL ON FUNCTION public.transition_batch_status(uuid, uuid, text) FROM authenticated;
REVOKE ALL ON FUNCTION public.apply_order_inventory_guard(uuid, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_order_inventory_guard(uuid, text, uuid) FROM anon;
REVOKE ALL ON FUNCTION public.apply_order_inventory_guard(uuid, text, uuid) FROM authenticated;
-- Переприсвоение (CREATE OR REPLACE не сбрасывает гранты; для детерминизма)
REVOKE ALL ON FUNCTION public.apply_order_write_off_atomic(uuid, uuid, jsonb, text, text, boolean, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_order_write_off_atomic(uuid, uuid, jsonb, text, text, boolean, boolean) FROM anon;
REVOKE ALL ON FUNCTION public.apply_order_write_off_atomic(uuid, uuid, jsonb, text, text, boolean, boolean) FROM authenticated;
REVOKE ALL ON FUNCTION public.apply_inventory_write_off_batch(uuid, jsonb, uuid, uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_inventory_write_off_batch(uuid, jsonb, uuid, uuid, text, text) FROM anon;
REVOKE ALL ON FUNCTION public.apply_inventory_write_off_batch(uuid, jsonb, uuid, uuid, text, text) FROM authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.reserve_order_inventory(uuid, uuid) TO service_role';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.release_order_reservations(uuid, text) TO service_role';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.reserve_batch_inventory(uuid) TO service_role';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.transition_batch_status(uuid, uuid, text) TO service_role';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.apply_order_inventory_guard(uuid, text, uuid) TO service_role';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.apply_order_write_off_atomic(uuid, uuid, jsonb, text, text, boolean, boolean) TO service_role';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.apply_inventory_write_off_batch(uuid, jsonb, uuid, uuid, text, text) TO service_role';
  END IF;
END $$;

-- ============================================================================
-- КОНТРАКТЫ ВЫЗОВА (маршруты/движок):
--   • POST /api/orders/[id]/production/start и PATCH /api/orders/[id]
--     (CONFIRMED→PREPARING): apply_order_inventory_guard(order,'PREPARING')
--     в транзакции перехода → недостаток сырья = 409, статус не меняется.
--   • POST /api/orders/[id]/ready и PATCH (PREPARING→READY): guard 'READY'
--     → 409 при партии заказа в in_progress; остаток резерва освобождается.
--   • отмена заказа (любой путь → status CANCELLED): guard 'CANCELLED'
--     → освобождение неиспользованного количества.
--   • PATCH /api/production/batches/[id]: transition_batch_status —
--     ОДНА транзакция на переход (прежде: проверка списания + отдельный
--     UPDATE = гонка). Ошибки → [batch_transition] <kind> (маппинг в route).
--   • POST /api/inventory/write-off: RPC 0081/0071 без изменения контракта;
--     погашение резервов выполняется в шагах 6.5 / 3.5.
-- RAISE-теги: [order_reserve] / [batch_reserve] / [batch_transition] /
--   [order_inventory_guard] / (сохранены) [order_write_off] / [write_off_batch].
-- ============================================================================
