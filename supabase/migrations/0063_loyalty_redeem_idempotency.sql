-- 0063_loyalty_redeem_idempotency.sql
-- Gate 22 F4 (Этап 2а): атомарная идемпотентность списания бонусов за заказ.
--
-- Проблема (находка верификатора 22-b): redeemPoints в приложении работал
-- check-then-act — SELECT существующего REDEEM, затем RPC deduct_bonus_balance,
-- затем отдельная INSERT записи журнала. Параллельные запросы на один заказ
-- проходили проверку одновременно и списывали баланс дважды (две REDEEM-строки).
--
-- Решение: единственный RPC redeem_bonus_for_order, который ПОД блокировкой
-- строки профиля (FOR UPDATE) проверяет существующий REDEEM, списывает баланс
-- и пишет журнал — одна SQL-транзакция. Плюс частичный уникальный индекс как
-- последний рубеж защиты (на случай прямых вставок в обход RPC).
--
-- Обратная совместимость: deduct_bonus_balance не меняется (сигнатура/поведение
-- 0045 сохранены); новые вызовы идут через redeem_bonus_for_order.

-- === 1. Частичный уникальный индекс: один REDEEM на (пользователь, заказ) ===
CREATE UNIQUE INDEX IF NOT EXISTS uq_loyalty_redeem_order
  ON public.loyalty_transactions(user_id, order_id)
  WHERE type = 'REDEEM' AND order_id IS NOT NULL;

-- === 2. Атомарный redeem: блокировка + проверка + списание + журнал ===
CREATE OR REPLACE FUNCTION public.redeem_bonus_for_order(
  p_user_id TEXT,
  p_order_id TEXT,
  p_points INTEGER
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_new_balance INTEGER;
  v_current INTEGER;
BEGIN
  IF p_points <= 0 THEN
    RAISE EXCEPTION 'deduct points must be positive';
  END IF;

  SELECT COALESCE(bonus_balance, 0) INTO v_current
    FROM public.profiles
   WHERE id = p_user_id::uuid
   FOR UPDATE; -- сериализует параллельные redeem одного пользователя

  IF v_current IS NULL THEN
    RAISE EXCEPTION 'user not found: %', p_user_id;
  END IF;

  -- Идемпотентность: проверка ПОД блокировкой — гонка исключена
  IF EXISTS (
    SELECT 1 FROM public.loyalty_transactions
     WHERE user_id = p_user_id::uuid
       AND order_id = p_order_id::uuid
       AND type = 'REDEEM'
  ) THEN
    RAISE EXCEPTION 'loyalty redeem already exists for order %', p_order_id;
  END IF;

  IF v_current < p_points THEN
    RAISE EXCEPTION 'insufficient balance: has %, needs %', v_current, p_points;
  END IF;

  UPDATE public.profiles
     SET bonus_balance = v_current - p_points
   WHERE id = p_user_id::uuid
   RETURNING bonus_balance INTO v_new_balance;

  -- Журнал пишется в той же транзакции, что и списание (инвариант balance+ledger)
  INSERT INTO public.loyalty_transactions
    (user_id, type, amount, description, order_id, created_at)
  VALUES
    (p_user_id::uuid, 'REDEEM', -p_points,
     'Списание для заказа #' || right(p_order_id, 6),
     p_order_id::uuid, NOW());

  RETURN v_new_balance;
END;
$$;

-- === 3. Гранты: money/bonus RPC — только service_role (паритет 0036 §3) ===
DO $$
DECLARE
  fn record;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure AS sig
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'redeem_bonus_for_order'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated;', fn.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role;', fn.sig);
  END LOOP;
END $$;
