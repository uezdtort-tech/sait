-- ============================================================================
-- 0102_money_journal_alignment.sql
--
-- Аудит финансового контура (см. docs/pay/MONEY_LEDGERS_AUDIT.md):
--
-- ФИКС 1. Неоднозначность add_confectioner_balance — тот же дефект, что
--    0094 уже чинил для deduct_confectioner_balance, но для add пропущен.
--    Существуют ДВА оверлоада: 0013 (text, integer) и 0038 (text, integer,
--    text default, text default, jsonb default). Вызов с двумя именованными
--    аргументами (p_confectioner_id, p_amount) подходит ОБЕМ →
--    PostgreSQL 42725 «function ... is not unique», PostgREST PGRST201/500.
--    Эмпирическое доказательство: scripts/db/probe-overload-resolution.mjs
--    (T1: ERROR 42725; T2: 5-арг вызов OK, журнал confectioner_transactions
--    получает запись).
--    Поражённые вызовы (src):
--      • POST /api/admin/payouts [reject] — возврат резерва кондитеру
--        (admin/payouts/route.ts, rpc add_confectioner_balance 2-арг);
--      • POST /api/payouts/request [reserve race] — компенсация резерва
--        (payouts/request/route.ts, rpc add_confectioner_balance 2-арг).
--    Оба пути падали с «REFUND FAILED — РУЧНАЯ СВЕРКА» / «COMPENSATION FAILED»,
--    резерв не возвращался. 0038 проектировала для них типы журнала
--    'payout_reject_refund' / 'payout_reserve_compensation' — они никогда
--    не писались, потому что вызовы не резолвились вовсе.
--    РЕШЕНИЕ (прецедент 0094): DROP 2-арг оверлоада. Все вызовы резолвятся
--    в 0038-версию (надмножество: та же семантика FOR UPDATE/guard + запись
--    журнала). Код вызовов одновременно переведён на явную 5-арг форму
--    с корректными p_type (см. src, коммиты вокруг этого миграционного файла).
--
--    ROLLBACK (восстановление 0013-тела, только если нужен старый оверлоад):
--      CREATE FUNCTION public.add_confectioner_balance(p_confectioner_id TEXT, p_amount INTEGER)
--      RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
--      DECLARE v_new_balance INTEGER;
--      BEGIN
--        IF p_amount <= 0 THEN RAISE EXCEPTION 'add amount must be positive'; END IF;
--        UPDATE public.confectioners SET balance = COALESCE(balance,0) + p_amount
--         WHERE id = p_confectioner_id RETURNING balance INTO v_new_balance;
--        IF v_new_balance IS NULL THEN
--          RAISE EXCEPTION 'confectioner not found: %', p_confectioner_id; END IF;
--        RETURN v_new_balance;
--      END $$;
--      (внимание: возврат оверлоада возвращает и неоднозначность 2-арг вызовов)
--
-- ФИКС 2. Расщеплённая модель учёта: выпуск эскроу (начисление продавцу)
--    не имел единого владельца факта. confectioner_transactions писал
--    'escrow_release' (журнал продавца, 0038), а платформенный журнал
--    financial_ledger (0063a) не знал про отток продавцу вовсе: CHECK
--    entry_type допускал только платёжные/возвратные события. Итог: сверить
--    «деньги пришли − деньги отданы продавцам» по одному журналу было нельзя.
--    РЕШЕНИЕ: новый тип 'escrow_released' (−payout, отток платформы продавцу).
--    Запись пишет приложение после факта (fail-safe, recordFinancialEntrySafe,
--    cron/escrow-release; тот же паттерн, что payment_succeeded/refund_*).
--    Идемпотентность: idempotency_key = 'escrow-released:<order_id>',
--    дедуп uq_financial_ledger_idem_key.
--    Знак: sum(financial_ledger.amount) по платформенному маршруту =
--    «получено от клиентов − отдано продавцам» (≈ комиссия + коррекции).
--    Прямые платежи кондитеру (0093) не проходят через платформенный контур
--    и в этом журнале отражаются только lifecycle-событиями; см. аудит.
--
-- Идемпотентность миграции: полная (IF EXISTS / DO-гварды).
-- Верификация: scripts/db/probe-ledger-reconciliation.mjs (сверка журнала
-- и схемы), scripts/db/probe-overload-resolution.mjs (T1 должен резолвиться
-- после DROP → OK с журналом).
-- ============================================================================

-- ===== ФИКС 1: DROP неоднозначного 2-арг оверлоада add_confectioner_balance =====
DROP FUNCTION IF EXISTS public.add_confectioner_balance(TEXT, INTEGER);

-- Контроль: остаётся ровно одна сигнатура (0038, 5-арг с дефолтами).
DO $mig$
DECLARE
  v_overloads INT;
BEGIN
  SELECT count(*) INTO v_overloads
    FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace
     AND p.proname = 'add_confectioner_balance';
  IF v_overloads <> 1 THEN
    RAISE EXCEPTION '0102: ожидалась ровно 1 сигнатура add_confectioner_balance, найдено %', v_overloads;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
     WHERE p.pronamespace = 'public'::regnamespace
       AND p.proname = 'add_confectioner_balance'
       AND pg_get_function_identity_arguments(p.oid)
             = 'p_confectioner_id text, p_amount integer, p_type text, p_order_id text, p_metadata jsonb'
  ) THEN
    RAISE EXCEPTION '0102: оставшаяся сигнатура add_confectioner_balance не 0038-версия — миграция прервана';
  END IF;
END
$mig$;

COMMENT ON FUNCTION public.add_confectioner_balance(TEXT, INTEGER, TEXT, TEXT, JSONB) IS
  'PAY-2 (0038, 0102): единственное начисление баланса. balance + totalEarnings, журнал confectioner_transactions в той же транзакции. Вызовы: 5-арг явные (p_type: payout_reject_refund | payout_reserve_compensation | opening_balance | credit). 2-арг оверлоад 0013 удалён в 0102 (42725 неоднозначность, прецедент 0094).';

-- ===== ФИКС 2: financial_ledger знает отток продавцу ('escrow_released') =====
-- Расширяем documented contract CHECK. Существующие строки удовлетворяют
-- новому списку — замена безопасна (drop+add в одной транзакции миграции).
DO $mig$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'financial_ledger_entry_type_check'
       AND conrelid = 'public.financial_ledger'::regclass
  ) THEN
    ALTER TABLE public.financial_ledger DROP CONSTRAINT financial_ledger_entry_type_check;
  END IF;

  ALTER TABLE public.financial_ledger ADD CONSTRAINT financial_ledger_entry_type_check
    CHECK (entry_type IN (
      'payment_created', 'payment_succeeded', 'payment_canceled',
      'refund_requested', 'refund_sent', 'refund_send_failed',
      'refund_confirmed', 'escrow_released', 'adjustment'
    ));

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'financial_ledger_entry_type_check'
       AND conrelid = 'public.financial_ledger'::regclass
       AND pg_get_constraintdef(oid) ILIKE '%escrow_released%'
  ) THEN
    RAISE EXCEPTION '0102: financial_ledger_entry_type_check не содержит escrow_released';
  END IF;
END
$mig$;

COMMENT ON COLUMN public.financial_ledger.entry_type IS
  'payment_created | payment_succeeded | payment_canceled | refund_requested | refund_sent | refund_send_failed | refund_confirmed | escrow_released (0102: −payout, отток платформы продавцу; пишет cron/escrow-release после факта, key escrow-released:<order_id>) | adjustment';

COMMENT ON COLUMN public.financial_ledger.idempotency_key IS
  'Дедуп записей журнала (uq_financial_ledger_idem_key): повторная вставка с тем же ключом — no-op. Ключи: pay-created:* | pay-succeeded:* | pay-canceled:* | refund-*:* | escrow-released:<order_id> (0102, самовосстановление окна крэша при повторном прогоне cron).';
