-- 0093_direct_payment_rails.sql
-- Разделяет расчёты через платформу и напрямую с кондитером.
-- Идемпотентно; не меняет существующие платёжные записи и не затрагивает PG volumes.

BEGIN;

ALTER TYPE public.payment_method ADD VALUE IF NOT EXISTS 'bank_transfer';
ALTER TYPE public.payment_method ADD VALUE IF NOT EXISTS 'direct_other';

CREATE TABLE IF NOT EXISTS public.marketplace_payment_controls (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  platform_enabled BOOLEAN NOT NULL DEFAULT true,
  direct_bank_enabled BOOLEAN NOT NULL DEFAULT true,
  direct_other_enabled BOOLEAN NOT NULL DEFAULT false,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.marketplace_payment_controls (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.confectioner_payment_preferences (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  platform_enabled BOOLEAN NOT NULL DEFAULT true,
  direct_bank_enabled BOOLEAN NOT NULL DEFAULT false,
  direct_other_enabled BOOLEAN NOT NULL DEFAULT false,
  bank_recipient TEXT,
  bank_name TEXT,
  bank_account TEXT,
  bank_bik TEXT,
  bank_inn TEXT,
  payment_instructions TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT confectioner_payment_bank_account_length
    CHECK (bank_account IS NULL OR length(bank_account) BETWEEN 20 AND 34),
  CONSTRAINT confectioner_payment_bik_length
    CHECK (bank_bik IS NULL OR length(bank_bik) = 9)
);

CREATE TABLE IF NOT EXISTS public.direct_payment_confirmations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  buyer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  confectioner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'RUB' CHECK (currency = 'RUB'),
  status TEXT NOT NULL DEFAULT 'awaiting_confectioner'
    CHECK (status IN ('awaiting_confectioner','confirmed_by_confectioner','disputed','cancelled')),
  method TEXT NOT NULL CHECK (method IN ('bank_transfer','direct_other')),
  note TEXT,
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (payment_id)
);

CREATE INDEX IF NOT EXISTS idx_direct_payment_confirmations_confectioner
  ON public.direct_payment_confirmations (confectioner_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_direct_payment_confirmations_buyer
  ON public.direct_payment_confirmations (buyer_id, created_at DESC);

ALTER TABLE public.marketplace_payment_controls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.confectioner_payment_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.direct_payment_confirmations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.marketplace_payment_controls FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.confectioner_payment_preferences FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.direct_payment_confirmations FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.marketplace_payment_controls TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.confectioner_payment_preferences TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.direct_payment_confirmations TO service_role;

COMMENT ON TABLE public.marketplace_payment_controls IS
  'Глобальные переключатели платёжных маршрутов; изменяет только администратор через service_role.';
COMMENT ON TABLE public.confectioner_payment_preferences IS
  'Выбор способов прямого расчёта кондитером и его банковские реквизиты; доступ только через проверенные API.';
COMMENT ON TABLE public.direct_payment_confirmations IS
  'Аудит прямых расчётов вне платформы. Подтверждение кондитера не является банковской сверкой и не переводит деньги в escrow.';

COMMIT;
