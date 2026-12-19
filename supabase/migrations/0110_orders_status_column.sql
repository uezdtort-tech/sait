-- 0110_orders_status_column.sql
-- ============================================================================
-- Инцидент прод 2026-12-19: дашборд отдавал HTTP 400
--   {"code":"42703","message":"column orders.status does not exist"}
-- Код (src/lib/supabase/use-dashboards.ts, src/app/api/orders/route.ts) читает
-- orders.status; жизненный цикл заказа канонично ведётся в order_status_history.
-- Владелец исправил на проде 2026-12-19 (ALTER + бэкфилл PENDING) — миграция
-- синхронизирует схему репо с прод-состоянием, чтобы свежий db:setup
-- воспроизводил тот же контракт.
--
-- Идемпотентно: ADD COLUMN IF NOT EXISTS; UPDATE затрагивает только NULL.
-- ============================================================================

BEGIN;

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS status TEXT;

UPDATE public.orders SET status = 'PENDING' WHERE status IS NULL;

COMMIT;
