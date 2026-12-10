-- 0103_direct_settlement.sql
-- Этап 1: прямой расчёт сторон. Платформа НЕ участник движения денег.
--
-- Модель (владелец, 2026-12-08):
--   Conditera организует взаимодействие (пожелания, предложение, согласование
--   состава и цены, заказ, сроки, переписка, подтверждение готовности), но не
--   становится финансовым посредником: деньги покупатель переводит кондитеру
--   напрямую, платформа не хранит средства, не формирует общий баланс и не
--   распределяет выручку.
--
-- Жизненный цикл оплаты прямого заказа:
--   awaiting_payment  --(mark_paid: покупатель отметил «Я оплатил»)-->  payment_claimed
--   payment_claimed   --(reject_claim: кондитер НЕ подтвердил получение)--> awaiting_payment
--                     (расхождение статусов: заказ ОСТАЁТСЯ на согласовании,
--                      НЕ объявляется оплаченным автоматически)
--   awaiting_payment|payment_claimed --(confirm: кондитер подтвердил получение)--> confirmed
--   -> только после подтверждения кондитера orders.payment_status: pending→succeeded
--      и открывается производство (гейты PENDING→CONFIRMED в API-слое).
--
-- ПРИНЦИПЫ МИГРАЦИИ (обязательство владельца):
--   • Строго АДДИТИВНО: ни одна старая функция/колонка/переключатель не
--     отключается и не удаляется. Legacy-контур YooKassa остаётся в БД для
--     ранее созданных платежей.
--   • Guard-триггер — ЗАЩИТА нового контура, а не отключение старого: он не
--     меняет поведение legacy-заказов (payment_method != 'direct'), но делает
--     НЕВОЗМОЖНЫМ затягивание прямого заказа в эскроу/выплаты платформы —
--     включая попытки через webhook, крон escrow-release, RPC и ручные UPDATE.
--
-- ROLLBACK-план: DROP TRIGGER trg_orders_direct_money_guard ON public.orders;
--   DROP FUNCTION public.orders_direct_money_guard(); (колонки можно оставить —
--   они nullable/декоративные; constraint вернуть на 4 статуса 0093).

-- 1. Новый статус прямого платежа: покупатель отметил оплату, ждём
--    подтверждения кондитера. Расширение CHECK (замена 4-значного набора 0093).
DO $$
DECLARE
    c TEXT;
BEGIN
    -- Находим старый unnamed CHECK (0093 создавал его inline) по сигнатуре.
    SELECT conname INTO c
    FROM pg_constraint
    WHERE conrelid = 'public.direct_payments'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%awaiting_payment%'
      AND pg_get_constraintdef(oid) ILIKE '%confirmed%'
    LIMIT 1;
    IF c IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.direct_payments DROP CONSTRAINT %I', c);
    END IF;
    -- Идемпотентность: добавляем, только если расширенного CHECK ещё нет.
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.direct_payments'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%payment_claimed%'
    ) THEN
        ALTER TABLE public.direct_payments ADD CONSTRAINT direct_payments_status_check
            CHECK (status IN ('awaiting_payment', 'payment_claimed', 'confirmed', 'disputed', 'cancelled'));
    END IF;
END $$;

-- 2. Служебные поля цикла «отметил оплату → подтвердил/отклонил» (аддитивно).
ALTER TABLE public.direct_payments ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ;
ALTER TABLE public.direct_payments ADD COLUMN IF NOT EXISTS claim_note TEXT;
ALTER TABLE public.direct_payments ADD COLUMN IF NOT EXISTS claim_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.direct_payments ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ;
ALTER TABLE public.direct_payments ADD COLUMN IF NOT EXISTS reject_reason TEXT;

COMMENT ON COLUMN public.direct_payments.claimed_at IS
    'Этап 1: момент, когда покупатель отметил «Я оплатил» (mark_paid). Заявление покупателя, не банковская сверка.';
COMMENT ON COLUMN public.direct_payments.claim_note IS
    'Этап 1: необязательный комментарий покупателя к отметке об оплате (референс перевода), <=500 симв.';
COMMENT ON COLUMN public.direct_payments.claim_attempts IS
    'Этап 1: число отметок «Я оплатил» (reject_claim возвращает заказ на согласование, повторная отметка увеличивает счётчик).';
COMMENT ON COLUMN public.direct_payments.rejected_at IS
    'Этап 1: момент отклонения отметки кондитером (reject_claim) — заказ остаётся на согласовании.';
COMMENT ON COLUMN public.direct_payments.reject_reason IS
    'Этап 1: необязательная причина отклонения отметки об оплате, <=500 симв.';

-- 3. Guard-триггер: прямой заказ НЕ МОЖЕТ войти в финансовый контур платформы.
--    • payment_status escrow/released для payment_method='direct' — запрет
--      при ЛЮБОМ изменении строки (INSERT/UPDATE): и переход статуса в
--      escrow/released, и смена payment_method на 'direct' у заказа, уже
--      висящего в escrow/released (в этом случае статус сам мог не меняться —
--      проверка поэтому НЕ привязана к факту смены payment_status).
--      Легаси-строки (payment_method != 'direct') guard не трогает вовсе;
--      выход из (гипотетической) аномалии не заблокирован: любой UPDATE,
--      приводящий статус к валидному прямому значению, проходит.
--    • payout_* и escrow_released_at на прямом заказе не выставляются никогда
--      (эти колонки заполняют только контуры эскроу/выплат платформы).
--    • commission_rate_snapshot не переписывается после создания (комиссии
--      платформы на прямой расчёт не начисляются).
CREATE OR REPLACE FUNCTION public.orders_direct_money_guard() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.payment_method = 'direct' THEN
        IF TG_OP = 'INSERT' THEN
            IF NEW.payment_status IN ('escrow', 'released') THEN
                RAISE EXCEPTION 'DIRECT_ORDER_NO_PLATFORM_MONEY: прямой заказ не может создаваться в статусе % (этап 1: платформа не участник расчётов)', NEW.payment_status;
            END IF;
        ELSE
            -- Инвариант «direct-заказ вне эскроу платформы» защищается при
            -- любом UPDATE строки (дефект-фикс 2026-12-10: ранее проверка
            -- срабатывала только при смене payment_status, и заказ в escrow
            -- мог быть «переклеен» в direct сменой payment_method).
            IF NEW.payment_status IN ('escrow', 'released') THEN
                RAISE EXCEPTION 'DIRECT_ORDER_NO_PLATFORM_MONEY: прямой заказ не может быть переведён в % (этап 1: платформа не участник расчётов; эскроу/выплаты платформы к нему не применимы)', NEW.payment_status;
            END IF;
            IF NEW.payout_reserved_at IS DISTINCT FROM OLD.payout_reserved_at
               OR NEW.payout_request_id IS DISTINCT FROM OLD.payout_request_id
               OR NEW.payout_transferred_at IS DISTINCT FROM OLD.payout_transferred_at
               OR NEW.escrow_released_at IS DISTINCT FROM OLD.escrow_released_at
               OR NEW.commission_rate_snapshot IS DISTINCT FROM OLD.commission_rate_snapshot THEN
                RAISE EXCEPTION 'DIRECT_ORDER_NO_PAYOUT: поля выплат/комиссий платформы не применимы к прямому заказу (этап 1)';
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_orders_direct_money_guard ON public.orders;
CREATE TRIGGER trg_orders_direct_money_guard
    BEFORE INSERT OR UPDATE ON public.orders
    FOR EACH ROW
    EXECUTE FUNCTION public.orders_direct_money_guard();

COMMENT ON FUNCTION public.orders_direct_money_guard() IS
    'Этап 1 (прямой расчёт): запрет затягивания payment_method=direct заказов в эскроу/выплаты платформы — при любом изменении строки, включая смену payment_method на direct у заказа в escrow/released. Защита нового контура, не отключение legacy.';

-- 4. Реквизиты-снимок обязателен для новых прямых платежей: приложение
--    (checkout / orders) всегда кладёт непустой destination_snapshot; на уровне
--    БД для СУЩЕСТВУЮЩИХ строк ничего не меняем (аддитивность).
COMMENT ON TABLE public.direct_payments IS
    'Этап 1: прямой расчёт сторон. Покупатель отмечает оплату (payment_claimed), кондитер подтверждает фактическое получение (confirmed); при расхождении заказ остаётся на согласовании. Не участвует в эскроу/выплатах платформы (guard-триггер trg_orders_direct_money_guard).';
