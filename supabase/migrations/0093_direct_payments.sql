-- 0093_direct_payments.sql
-- Маршрут Б: прямые платежи кондитеру (деньги НЕ проходят через контур платформы).
--
-- Правила (владелец, §8):
--   • Подтверждение кондитером ≠ банковская сверка. Мы фиксируем только ЗАЯВЛЕНИЕ
--     кондитера о получении денег, без банковских транзакций платформы.
--   • Прямой платёж НЕ попадает в эскроу платформы (orders.payment_status
--     переводится в 'succeeded', а НЕ 'escrow'), НЕ становится выплатой Conditera
--     (кроны/заявки выплат фильтруют payment_status='released' — прямой маршрут в
--     них не попадает) и НЕ увеличивает баланс платформы.
--   • Разделение денег: финансовый журнал платформы (financial_ledger) для прямых
--     платежей НЕ пишется — журнал ведётся в самой таблице direct_payments.

-- 1. Новый метод оплаты для orders.payment_method / payments.method.
--    ALTER TYPE ... ADD VALUE нельзя в транзакции с обращением к типу — поэтому
--    блок выполняется отдельно (миграции применяются последовательно).
ALTER TYPE payment_method ADD VALUE IF NOT EXISTS 'direct';

-- 2. Прямые платежи: один на заказ (UNIQUE order_id).
CREATE TABLE IF NOT EXISTS public.direct_payments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    confectioner_user_id UUID NOT NULL,
    amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    method TEXT NOT NULL DEFAULT 'bank_transfer'
        CHECK (method IN ('bank_transfer', 'other')),
    status TEXT NOT NULL DEFAULT 'awaiting_payment'
        CHECK (status IN ('awaiting_payment', 'confirmed', 'disputed', 'cancelled')),
    -- Снимок реквизитов кондитера НА МОМЕНТ ЗАКАЗА (позже реквизиты могут меняться)
    destination_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    -- Назначение платежа для покупателя (вводится в банковском приложении)
    payment_purpose TEXT NOT NULL,
    buyer_note TEXT,
    dispute_reason TEXT,
    resolution_note TEXT,
    confirmed_at TIMESTAMPTZ,
    confirmed_by UUID,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT direct_payments_order_unique UNIQUE (order_id)
);

CREATE INDEX IF NOT EXISTS idx_direct_payments_confectioner
    ON public.direct_payments(confectioner_user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_direct_payments_order
    ON public.direct_payments(order_id);

-- 3. История изменения глобальных настроек способов оплаты (админ).
CREATE TABLE IF NOT EXISTS public.payment_settings_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    changed_by UUID,
    changes JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_settings_history_created
    ON public.payment_settings_history(created_at DESC);

-- 4. Глобальные переключатели способов оплаты (админ) в site_settings.
--    Значения по умолчанию: YooKassa включена, прямые платежи включены
--    (маршрут Б — требование владельца), банковский перевод включён.
--    site_settings не имеет unique-констрейнта на "key" (PK = id TEXT),
--    поэтому ON CONFLICT недоступен — идемпотентность через WHERE NOT EXISTS.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.site_settings WHERE "key" = 'payments_yookassa_enabled') THEN
        INSERT INTO public.site_settings ("id", "key", "value", "category", "description", "updatedAt")
        VALUES (gen_random_uuid()::text, 'payments_yookassa_enabled', 'true', 'payments', 'Оплата через Conditera (YooKassa) включена глобально', now());
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.site_settings WHERE "key" = 'payments_direct_enabled') THEN
        INSERT INTO public.site_settings ("id", "key", "value", "category", "description", "updatedAt")
        VALUES (gen_random_uuid()::text, 'payments_direct_enabled', 'true', 'payments', 'Прямые платежи кондитеру включены глобально', now());
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.site_settings WHERE "key" = 'payments_bank_transfer_enabled') THEN
        INSERT INTO public.site_settings ("id", "key", "value", "category", "description", "updatedAt")
        VALUES (gen_random_uuid()::text, 'payments_bank_transfer_enabled', 'true', 'payments', 'Банковский перевод кондитеру включён глобально', now());
    END IF;
END $$;

-- 5. RLS: fail-closed. Доступ через service-role (supabaseAdmin) с ручными
--    гейтами в API — как у остальных финансовых таблиц проекта.
ALTER TABLE public.direct_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_settings_history ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.direct_payments IS
    'Маршрут Б: прямые платежи кондитеру. Подтверждение кондитера - заявление о получении, НЕ банковская сверка. Не участвует в эскроу/выплатах платформы.';
