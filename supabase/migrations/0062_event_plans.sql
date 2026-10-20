-- 0062_event_plans.sql
-- ============================================================================
-- Gate 19 (Часть II, §10): упрощённый Event Planner — план комплексного
-- мероприятия, объединяющий заявки на несколько услуг/площадок/товаров.
--
-- Принципы (по промпту Gate 19):
--  - НЕ единый checkout нескольких поставщиков (платёжная архитектура это
--    не поддерживает) — план агрегирует компоненты со СВОИМИ обязательствами;
--  - у каждого компонента собственный статус (частично подтверждённое
--    мероприятие — штатный сценарий);
--  - деньги: только целевые суммы для планирования (информационно), реальный
--    платёж остаётся в orders/payments — n8n/план не создаёт финансовый эффект.
--
-- Схема: UUID PK, owner FK → auth.users, RLS owner-only (план приватен),
-- идемпотентные индексы; статусы CHECK-констрейнтами.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.event_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  event_type TEXT,
  event_date DATE,
  city TEXT,
  guests_count INTEGER CHECK (guests_count IS NULL OR (guests_count > 0 AND guests_count <= 100000)),
  budget_coplan BIGINT NOT NULL DEFAULT 0 CHECK (budget_coplan >= 0),
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'planning'
    CHECK (status IN ('planning', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_event_plans_user ON public.event_plans(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.event_plan_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES public.event_plans(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL
    CHECK (item_type IN ('service', 'venue', 'product', 'inquiry', 'custom')),
  ref_id TEXT,
  title TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  provider_role TEXT,
  price_coplan BIGINT NOT NULL DEFAULT 0 CHECK (price_coplan >= 0),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'requested', 'confirmed', 'declined', 'cancelled')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_event_plan_items_plan ON public.event_plan_items(plan_id, created_at);

-- ===== RLS: план виден и управляем только владельцем =====
ALTER TABLE public.event_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_plan_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS event_plans_owner_all ON public.event_plans;
CREATE POLICY event_plans_owner_all ON public.event_plans
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS event_plan_items_owner_all ON public.event_plan_items;
CREATE POLICY event_plan_items_owner_all ON public.event_plan_items
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.event_plans p
      WHERE p.id = event_plan_items.plan_id AND p.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.event_plans p
      WHERE p.id = event_plan_items.plan_id AND p.user_id = auth.uid()
    )
  );

-- ===== Гранты (шаблон 0029) =====
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_plans TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_plans TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_plan_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_plan_items TO service_role;
