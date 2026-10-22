-- 0064_confectioner_balance_ledger.sql
-- Local Deployment Readiness (Этап 4): журнал баланса кондитера.
--
-- Проблема (аудит Gate 22 / Local Deployment): таблица confectioner_transactions
-- (0017) существует, но НИ ОДНА операция изменения confectioners.balance не
-- пишется в неё: release_escrow_order (0037), add_confectioner_balance (0036),
-- deduct_confectioner_balance (0013) и legacy CAS-фолбэк cron/escrow-release
-- меняли баланс «втихую» — кондитер видит итоговое число без истории,
-- дрейф баланса необнаружим, споры по выплатам неразрешимы.
--
-- Решение: каждая money-RPC пишет строку журнала В ТОЙ ЖЕ транзакции
-- (атомарность «баланс+журнал»), типы операций стандартизированы:
--   escrow_release      (+) — начисление из эскроу за заказ (0037)
--   payout_reserve      (−) — резервирование под заявку на выплату (0013)
--   payout_reject_refund(+) — возврат резерва при отклонении заявки (0036)
--   manual_adjustment   (±) — компенсации/ручные корректировки
--   escrow_release_compensation (−) — откат начисления legacy-фолбэком
-- Фактическая выплата (payout paid) баланс не меняет — резерв списан на
-- заявке; аудит выплаты остаётся в payout_requests (status/payout_transferred_at).
--
-- Совместимость: сигнатуры расширены ОПЦИОНАЛЬНЫМИ параметрами (существующие
-- вызовы с 2 аргументами продолжают работать); грант-блок — сигнатурно-независимый.
-- Попутно чинится битая RLS-политика 0039 (ссылалась на несуществующий user_id —
-- политика не создалась; RLS остался ENABLED без политик).

-- === 1. Индекс журнала ===
CREATE INDEX IF NOT EXISTS idx_confectioner_tx_conf_created
  ON public.confectioner_transactions ("confectionerId", "createdAt" DESC);

-- === 2. release_escrow_order: начисление + журнал атомарно ===
CREATE OR REPLACE FUNCTION public.release_escrow_order(
  p_order_id UUID,
  p_conf_id TEXT,
  p_payout INTEGER
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_claimed INTEGER;
  v_new_balance INTEGER;
BEGIN
  IF p_payout IS NULL OR p_payout < 0 THEN
    RAISE EXCEPTION 'payout must be >= 0';
  END IF;

  -- CAS-claim заказа: только один конкурентный воркер выигрывает.
  UPDATE public.orders
     SET escrow_released_at = now(),
         payment_status = 'released'
   WHERE id = p_order_id
     AND payment_status = 'escrow'
     AND escrow_released_at IS NULL
   RETURNING 1 INTO v_claimed;

  IF v_claimed IS NULL THEN
    RETURN 0;
  END IF;

  UPDATE public.confectioners
     SET balance = COALESCE(balance, 0) + p_payout,
         "totalEarnings" = COALESCE("totalEarnings", 0) + p_payout
   WHERE id = p_conf_id
   RETURNING balance INTO v_new_balance;

  IF v_new_balance IS NULL THEN
    RAISE EXCEPTION 'confectioner not found: %', p_conf_id;
  END IF;

  -- Журнал: в той же транзакции, что и начисление (откат при ошибке — целиком)
  INSERT INTO public.confectioner_transactions
    (id, "confectionerId", type, amount, description, "orderId", "balanceAfter", metadata)
  VALUES
    (gen_random_uuid()::text, p_conf_id, 'escrow_release', p_payout,
     'Начисление из эскроу по заказу #' || right(p_order_id::text, 6),
     p_order_id::text, v_new_balance,
     jsonb_build_object('source', 'release_escrow_order', 'orderPaymentStatus', 'released'));

  RETURN 1;
END;
$$;

-- === 3. add_confectioner_balance: начисление + журнал (тип/описание — опционально) ===
CREATE OR REPLACE FUNCTION public.add_confectioner_balance(
  p_confectioner_id TEXT,
  p_amount INTEGER,
  p_type TEXT DEFAULT 'manual_adjustment',
  p_description TEXT DEFAULT NULL,
  p_order_id TEXT DEFAULT NULL,
  p_metadata JSONB DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_balance INTEGER;
BEGIN
  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'add amount must be positive';
  END IF;

  UPDATE public.confectioners
     SET balance = COALESCE(balance, 0) + p_amount
   WHERE id = p_confectioner_id
   RETURNING balance INTO v_new_balance;

  IF v_new_balance IS NULL THEN
    RAISE EXCEPTION 'confectioner not found: %', p_confectioner_id;
  END IF;

  INSERT INTO public.confectioner_transactions
    (id, "confectionerId", type, amount, description, "orderId", "balanceAfter", metadata)
  VALUES
    (gen_random_uuid()::text, p_confectioner_id, p_type, p_amount,
     COALESCE(p_description, 'Начисление на баланс'),
     p_order_id, v_new_balance,
     COALESCE(p_metadata, jsonb_build_object('source', 'add_confectioner_balance')));

  RETURN v_new_balance;
END;
$$;

-- === 4. deduct_confectioner_balance: списание + журнал ===
CREATE OR REPLACE FUNCTION public.deduct_confectioner_balance(
  p_confectioner_id TEXT,
  p_amount INTEGER,
  p_type TEXT DEFAULT 'payout_reserve',
  p_description TEXT DEFAULT NULL,
  p_order_id TEXT DEFAULT NULL,
  p_metadata JSONB DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_new_balance INTEGER;
  v_current INTEGER;
BEGIN
  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'deduct amount must be positive';
  END IF;

  SELECT COALESCE(balance, 0) INTO v_current
    FROM public.confectioners
   WHERE id = p_confectioner_id
   FOR UPDATE; -- блокируем строку для транзакции

  IF v_current IS NULL THEN
    RAISE EXCEPTION 'confectioner not found: %', p_confectioner_id;
  END IF;

  IF v_current < p_amount THEN
    RAISE EXCEPTION 'insufficient balance: has %, needs %', v_current, p_amount;
  END IF;

  UPDATE public.confectioners
     SET balance = v_current - p_amount
   WHERE id = p_confectioner_id
   RETURNING balance INTO v_new_balance;

  INSERT INTO public.confectioner_transactions
    (id, "confectionerId", type, amount, description, "orderId", "balanceAfter", metadata)
  VALUES
    (gen_random_uuid()::text, p_confectioner_id, p_type, -p_amount,
     COALESCE(p_description, 'Списание с баланса'),
     p_order_id, v_new_balance,
     COALESCE(p_metadata, jsonb_build_object('source', 'deduct_confectioner_balance')));

  RETURN v_new_balance;
END;
$$;

-- === 5. Чиним RLS-политику 0039 (была по несуществующему user_id — не создалась) ===
DROP POLICY IF EXISTS confectioner_transactions_owner_select ON public.confectioner_transactions;
CREATE POLICY confectioner_transactions_owner_select
  ON public.confectioner_transactions
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.confectioners c
       WHERE c.id = "confectionerId"
         AND c."userId" = auth.uid()::text
    )
  );

GRANT SELECT ON public.confectioner_transactions TO authenticated;

-- === 6. Гранты: money RPC — только service_role (сигнатурно-независимо) ===
DO $$
DECLARE
  fn record;
  fname TEXT;
BEGIN
  FOREACH fname IN ARRAY ARRAY[
    'add_confectioner_balance',
    'deduct_confectioner_balance',
    'release_escrow_order'
  ] LOOP
    FOR fn IN
      SELECT p.oid::regprocedure AS sig
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname = fname
    LOOP
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated;', fn.sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role;', fn.sig);
    END LOOP;
  END LOOP;
END $$;
