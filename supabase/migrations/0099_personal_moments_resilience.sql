-- ============================================================================
-- 0099_personal_moments_resilience.sql — устойчивость связки
-- «Персональный момент (принятое предложение) ↔ заказ» к исключительным
-- ситуациям: частичные возвраты, повторная доставка webhook, сбои между
-- созданием заказа и записью связи, потерянный ответ checkout.
--
-- Части:
--   1. Backfill metadata.personal_moment из metadata.offerBinding — заказы,
--      оформленные до появления серверного снимка, попадают в область
--      сверки (reconciliation). Идемпотентно: только строки без
--      personal_moment; snapshot.items недоступен исторически — пустой
--      массив (сверка не притворяется, что состав известен).
--   2. Частичный индекс поиска кандидатов сверки по negotiationId —
--      /api/cron/personal-moments-reconcile и админ-рутина не сканируют
--      всю таблицу orders.
--   3. Комментарий-контракт metadata.personal_moment (серверный снимок
--      связки на момент оформления; НЕ изменяется после INSERT — путь
--      восстановления читает его как источник истины).
--
-- Дедупликация событий по ID операции провайдера НЕ требует новых
-- индексов: domain_events.dedup_key UNIQUE (частичный, 0060) —
-- идемпотентность обеспечивается на уровне БД при конкурентных webhook.
--
-- Идемпотентность: полная (IF NOT EXISTS / WHERE-гварды).
-- Совместимость: additive, существующие данные не ломаются.
-- ============================================================================

-- ===== 1. Backfill metadata.personal_moment из offerBinding =====
UPDATE public.orders
SET metadata = jsonb_set(
  COALESCE(metadata, '{}'::jsonb),
  '{personal_moment}',
  jsonb_build_object(
    'negotiationId',     metadata->'offerBinding'->>'negotiationId',
    'revisionId',        metadata->'offerBinding'->>'revisionId',
    'quotedPrice',       metadata->'offerBinding'->'quotedPrice',
    'quotedDeliveryCost', metadata->'offerBinding'->'quotedDeliveryCost',
    'validUntil',        metadata->'offerBinding'->>'validUntil',
    'boundAt',           metadata->'offerBinding'->>'boundAt',
    'backfilledAt',      to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'snapshot',          jsonb_build_object('items', '[]'::jsonb, 'backfilled', true)
  ),
  true
)
WHERE metadata->'offerBinding'->>'negotiationId' IS NOT NULL
  AND metadata->'personal_moment' IS NULL;

-- ===== 2. Индекс кандидатов сверки (partial, только Personal Moments) =====
CREATE INDEX IF NOT EXISTS idx_orders_personal_moment_neg
  ON public.orders ((metadata->'personal_moment'->>'negotiationId'))
  WHERE metadata->'personal_moment' IS NOT NULL;

COMMENT ON INDEX idx_orders_personal_moment_neg IS
  'Поиск заказов Personal Moments для сверки (cron/admin reconcile)';

-- ===== 3. Контракт metadata.personal_moment =====
DO $$
BEGIN
  EXECUTE $comment$
COMMENT ON COLUMN public.orders.metadata IS
  'Аудит/снимки checkout (idempotency_key, offerBinding, personal_moment, pricing, acceptance_snapshot). personal_moment — СЕРВЕРНЫЙ снимок связки «принятое предложение ↔ заказ»: negotiationId/revisionId/quotedPrice (копейки) + snapshot.items (состав позиций на момент оформления). Пишется ОДИН раз при INSERT (checkout); после создания заказа НИ ОДИН код-путь его не переписывает. Процедура сверки (/api/cron/personal-moments-reconcile) читает его для восстановления связи negotiations.order_id и/или order_items; флаг needs_review ставится в metadata.reconciliation, заказ НЕ притворяется оформленным.';
$comment$;
END $$;

-- ===== Сводка =====
-- 1) исторические заказы с offerBinding включены в область сверки;
-- 2) точечный индекс кандидатов — reconcile не сканирует orders целиком;
-- 3) дедуп событий по provider operation id обеспечен существующим
--    UNIQUE (dedup_key) 0060 — новые webhook-ключи пишут туда.
