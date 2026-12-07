# Деньги и заказ — реестр писателей (draft, Task 3-a)

Аудит конкурирующих писателей бизнес-фактов домена «Заказ + Деньги».
Enum-база: `payment_status` = pending | waiting_for_capture | succeeded | escrow | released | cancelled | refunded (0001:111-114); `order_status` = PENDING…CANCELLED, REFUNDED (0001:104-108). Пути указаны от `src/`, миграции от `supabase/migrations/`.

---

## Факт 1: orders.payment_status (деньги заказа: pending → escrow → released / cancelled / refunded / succeeded)
- **Владелец (кандидат):** `orders.payment_status`; канонический писатель — webhook YooKassa (`/api/payment/webhook`).
- **Писатели (конкурирующие):**
  - `app/api/orders/route.ts:521` — INSERT `pending` (POST /api/orders, legacy checkout-контур).
  - `app/api/checkout/route.ts:766-815` — INSERT без payment_status → DB-default `pending` (POST /api/checkout, основной контур).
  - `app/api/b2b/orders/route.ts:291` — INSERT `pending` (B2B invoice-заказ).
  - `app/api/payment/create/route.ts:235` — UPDATE `pending` (реинициализация оплаты, без CAS).
  - `app/api/payment/webhook/route.ts:345` — UPDATE `escrow`, CAS `.neq("payment_status","escrow")` (payment.succeeded / waiting_for_capture).
  - `app/api/payment/webhook/route.ts:671` — UPDATE `cancelled` + `status=CANCELLED`, CAS (payment.canceled).
  - `app/api/payment/webhook/route.ts:792` — UPDATE `refunded` (refund.succeeded, `fully_refunded=true`, без CAS).
  - `app/api/orders/[id]/cancel/route.ts:179` — UPDATE `refunded` (отмена с успешным провайдер-возвратом, без CAS).
  - `app/api/orders/[id]/direct-payment/route.ts:162` — UPDATE `succeeded`, CAS pending (confirm кондитера, маршрут Б).
  - `app/api/orders/[id]/direct-payment/route.ts:266` — UPDATE `cancelled`, CAS pending (resolve_dispute → cancelled).
  - `app/api/cron/escrow-release/route.ts:132` — UPDATE `released` + `escrow_released_at`, CAS (legacy-ветка releaseEscrowLegacy).
  - RPC `release_escrow_order` — `0037_payout_linkage.sql:119-125`, тело с ledger `0038_ledger_reconciliation.sql:206-212` — UPDATE `released` (атомарный claim+начисление, основной путь cron).
  - `app/api/payment/refund/route.ts:570` — UPDATE `refunded` (fallback при PGRST202 reserve_refund — 0035 не применена).
  - `app/api/orders/route.ts:615-622` — UPDATE `payment_status:"failed"` (отмена при нехватке бонусов) — **значения `failed` НЕТ в enum 0001:111-114**; ошибка апдейта не проверяется → заказ молча остаётся `pending`.
- **Конфликт/риск:** 6 поверхностей пишут один статус; «paid»-семантика размазана по трём значениям (escrow/succeeded/released), а `refunded` пишут и webhook (после подтверждения провайдера), и cancel-роут (сразу после 2xx провайдера) — разные моменты истины + битая запись `failed` вне enum.

## Факт 2: orders.status + order_status_history (жизненный цикл + audit-журнал переходов)
- **Владелец (кандидат):** `orders.status`; две параллельные статус-машины (PATCH-матрица `STATUS_TRANSITIONS` в `orders/[id]/route.ts` и движок `applyOrderTransition` в `lib/ops/lifecycle.ts`).
- **Писатели (конкурирующие):**
  - INSERT PENDING: `app/api/orders/route.ts:514`, `app/api/checkout/route.ts:774`, `app/api/b2b/orders/route.ts:286`.
  - `app/api/orders/[id]/route.ts:232-237` — PATCH, CAS `.eq("status", order.status)`, timestamps по статусу (:219-223).
  - `app/api/orders/[id]/accept/route.ts:96-101` — PENDING→CONFIRMED, CAS (кондитер принимает).
  - `lib/ops/lifecycle.ts:466-483` — `UPDATE orders SET status=…` в транзакции (FOR UPDATE+CAS); вызывают `orders/[id]/handoff:76`, `ready:52`, `complete:56`, `production/start:58`.
  - `app/api/payment/webhook/route.ts:671` — CANCELLED по payment.canceled (CAS).
  - `app/api/orders/[id]/cancel/route.ts:76-88` — CANCELLED, CAS + `cancelled_at`.
  - `app/api/orders/route.ts:615-622` — CANCELLED при неудачном redeemPoints (без CAS).
  - `app/api/courier/assign/route.ts:158-161` — IN_DELIVERY, **без CAS и без lifecycle-матрицы**.
- **Писатели order_status_history** (триггер orders_log_status удалён в 0061, пишут руками):
  - `webhook/route.ts:685-692` (system-cancel, changed_by NULL), `cancel/route.ts:105-113`, `orders/[id]/route.ts:262-270` (PATCH), `orders/route.ts:627-634` (system-cancel бонус-ветка), `accept/route.ts:116-124`, `courier/assign/route.ts:175-183`, `lib/ops/lifecycle.ts:489-493` (в транзакции движка).
- **Конфликт/риск:** факт «статус изменился» пишут 8 поверхностей; PATCH-роут и lifecycle-движок дублируют друг друга с РАЗНЫМИ матрицами переходов; courier/assign обходит обе; accept-путь пишет history, но не пишет `order.status_changed` в domain_events (асимметрия с PATCH).

## Факт 3: payments.status и payments.refund_amount
- **Владелец (кандидат):** `payments.status/refund_amount`; финальный писатель возврата — RPC `apply_yookassa_refund` (0039).
- **Писатели (конкурирующие):**
  - INSERT `pending`: `app/api/checkout/route.ts:1014-1027`, `app/api/payment/create/route.ts:199-215` (upsert по yookassa_payment_id), dev-mock `payment/create:143`.
  - `app/api/payment/webhook/route.ts:323-326` — UPDATE status = статус провайдера (succeeded/waiting_for_capture).
  - `app/api/payment/webhook/route.ts:647-650` — UPDATE `cancelled` (payment.canceled).
  - RPC `apply_yookassa_refund` — `0039_release_readiness.sql:134-144` — атомарное суммирование `refund_amount` + переход `status='refunded'` при полном возврате; дедуп по `yookassa_refund_events.refund_id` (:118-131). Вызывает webhook (`webhook/route.ts:764-769`).
  - `app/api/orders/[id]/cancel/route.ts:172-175` — UPDATE `payments.status='refunded'` после успешного refundPayment — **мимо RPC, refund_amount не трогает** (расхождение «статус refunded, сумма 0» до прихода webhook).
  - `app/api/payment/refund/route.ts:428,449,480` — слепые reset-ы `refund_amount: alreadyRefunded` (снятие временного резерва `reserve_refund` 0035:15, вызов `refund/route.ts:365`).
  - `app/api/payment/refund/route.ts:565-567` — fallback UPDATE `status='refunded'` (PGRST202, RPC 0035/0039 отсутствуют).
  - `app/api/payment/mock-confirm/route.ts:109-112` — UPDATE только `yookassa_payment_id` (не статус).
- **Конфликт/риск:** `refund_amount` имеет канонического писателя (RPC 0039), но рядом живут временный резерв reserve_refund и 3 слепых reset-а (окно «800/400» из аудита 18651d4); `payments.status='refunded'` пишут 3 поверхности с разной семантикой подтверждения.

## Факт 4: financial_ledger (платформенный журнал денег)
- **Владелец (кандидат):** `public.financial_ledger` (0063a:22-34, CHECK entry_type 0063a:52-56, UNIQUE idempotency_key 0063a:62-63); единственная точка записи — `lib/financial-ledger.ts:57-90` (`recordFinancialEntrySafe` :96).
- **Писатели (все через Safe-обёртку, entryType / idempotencyKey):**
  - `app/api/checkout/route.ts:1038-1050` — `payment_created`, amount 0, ключ `pay-created:{providerId|paymentId|orderId}`.
  - `app/api/payment/webhook/route.ts:453-466` — `payment_succeeded`, +amount, ключ `pay-succeeded:{paymentId|orderId}` (только у победителя escrow-CAS).
  - `app/api/payment/webhook/route.ts:653-662` — `payment_canceled`, amount 0, ключ `pay-canceled:{paymentId}`.
  - `app/api/payment/refund/route.ts:332-341` — `refund_requested`, amount 0, ключ `refund-requested:{refundId}`.
  - `app/api/payment/refund/route.ts:452-461` — `refund_send_failed`, ключ `refund-send-failed:{refundId}`.
  - `app/api/payment/refund/route.ts:506-518` — `refund_sent`, ключ `refund-sent:{refundId}`.
  - `app/api/payment/refund/route.ts:530-539` — `refund_confirmed` (db-only, provider нет), −amount, ключ `refund-confirmed:{refundId}`.
  - `app/api/payment/webhook/route.ts:884-894` — `refund_confirmed`, −amount, ключ `refund-confirmed:{providerRefundId}` (дедуп по ID провайдера).
- **Конфликт/риск:** журнал покрывает только YooKassa-контур: эскроу-релиз, выплаты и direct-платежи в него НЕ пишутся — движения кондитера журналируются во ВТОРОЙ журнал `confectioner_transactions` (0038:229-234, add/deduct-оверлоады 0038:83-172) → два несводимых денежных журнала; `adjustment` объявлен, писателей в src нет.

## Факт 5: confectioners.balance + totalEarnings (баланс кондитера)
- **Владелец (кандидат):** `confectioners.balance/"totalEarnings"` (0017, camelCase); канонический путь начисления — RPC `release_escrow_order`.
- **Писатели (конкурирующие):**
  - RPC `release_escrow_order` — `0037:131-134` / `0038:218-222` (balance+totalEarnings += payout, одна транзакция с claim заказа, ledger-строка confectioner_transactions) — вызывает `app/api/cron/escrow-release/route.ts:267-270`.
  - `app/api/cron/escrow-release/route.ts:115-120` — legacy CAS-цикл read-modify-write (начисление) и компенсация `:152-160` (вычитание) — активны при PGRST202.
  - RPC `deduct_confectioner_balance` — `0013:607`, фикс 0034:133, оверлоад с ledger 0038:125; дедуп оверлоадов 0094:11 — вызывает `app/api/payouts/request/route.ts:384-388` (резерв заявки).
  - RPC `add_confectioner_balance` — `0036:37`, оверлоад с ledger 0038:83 — вызывают `app/api/payouts/request/route.ts:466-469` (компенсация гонки) и `app/api/admin/payouts/route.ts:365-368` (reject → возврат резерва, гвард metadata.orders :335-336 против «печатного станка» P0-A).
  - `app/api/confectioner/onboarding/route.ts:377` — INSERT totalEarnings:0 (инициализация).
- **Конфликт/риск:** баланс двигают 4 поверхности (RPC-claim, legacy CAS-цикл, deduct при заявке, add при reject/компенсации); legacy-ветка крона — единственное место с неатомарным read-modify-write и ручной компенсацией (окно потери/двойного начисления), при этом отказ RPC-пути и fallback молча меняют владельца факта.

## Факт 6: direct_payments (маршрут Б — деньги мимо платформы)
- **Владелец (кандидат):** `direct_payments.status` (awaiting_payment|confirmed|disputed|cancelled, 0093:27-28); единственный контур — `orders/[id]/direct-payment`.
- **Писатели (конкурирующие):**
  - `app/api/checkout/route.ts:993-1007` — INSERT `awaiting_payment` (единственный создатель, method=bank_transfer).
  - `app/api/orders/[id]/direct-payment/route.ts:149-155` — confirm → `confirmed` CAS awaiting_payment (только кондитер).
  - `app/api/orders/[id]/direct-payment/route.ts:212-218` — dispute → `disputed` CAS (покупатель/кондитер).
  - `app/api/orders/[id]/direct-payment/route.ts:247-260` — resolve_dispute → `confirmed|cancelled` CAS (админ).
  - Побочные записи в orders.payment_status из этого же роута: `:160-165` (confirm → `succeeded`) и `:263-270` (resolve cancelled → `cancelled`).
  - Read-only: `app/api/confectioner/direct-payments/route.ts:33`.
- **Конфликт/риск:** прямых конкурентов нет (OK), но resolve_dispute→`confirmed` НЕ синхронизирует orders.payment_status (если спор открыт до confirm, заказ остаётся `pending` при dp=`confirmed`) — частичное дублирование факта «оплачен» между двумя таблицами.

## Факт 7: payouts / payout_requests (выплаты)
- **Владелец (кандидат):** `payout_requests.status` (PAY-3 стейт-машина, комментарий 0036:98); фактическая выплата подтверждается метками на заказах.
- **Писатели (конкурирующие):**
  - `app/api/payouts/request/route.ts:362-376` — INSERT `pending` (metadata.orders, резерв через deduct).
  - `app/api/admin/payouts/route.ts:206-217` — INSERT `pending` (legacy POST: заявка БЕЗ списания/состава → никогда не может быть paid, 422 на :420-425).
  - `app/api/admin/payouts/route.ts:284-297` — approve: pending→approved (CAS `casTransition` :231-239).
  - `app/api/admin/payouts/route.ts:314-325` — reject: pending|approved→rejected (CAS) + unreserve заказов :340-344 + add_confectioner_balance :365.
  - `app/api/admin/payouts/route.ts:435-460` — complete: approved→paid + массовая CAS-маркировка `orders.payout_transferred_at` (:435-443, единственный писатель этой колонки).
  - `app/api/payouts/request/route.ts:393-396` — self-reject при сбое deduct; `:436-444` — CAS-компенсация rejected + unreserve :457-461.
  - Резерв/привязка заказов: `payouts/request:409-416` (`payout_reserved_at`+`payout_request_id`, CAS по payment_status='released').
- **Конфликт/риск:** два создателя заявок с разной семантикой денег (с резервом / без); факты «выплачено» живут в трёх местах (статус заявки, orders.payout_transferred_at, confectioners.balance, списанный при создании) — согласованность держится на CAS-гвардах, а не на владельце.

## Факт 8: loyalty_transactions + profiles.bonus_balance (бонусы)
- **Владелец (кандидат):** `loyalty_transactions` (журнал) + `profiles.bonus_balance` (сальдо, двигают только RPC).
- **Писатели (конкурирующие):**
  - `lib/loyalty.ts:112-116` — RPC `add_bonus_balance` (все начисления через recordLoyaltyTx :109-162; RPC фикс 0045).
  - `lib/loyalty.ts:268-272` — RPC `deduct_bonus_balance` (redeemPoints :212-314, дедуп по REDEEM order_id :227-242).
  - INSERT транзакций: `loyalty.ts:139-152` (EARN/BONUS_*/…) и `loyalty.ts:292-302` (REDEEM, −points).
  - `app/api/payment/webhook/route.ts:583-601` — `awardOrderPoints` (EARN за заказ, гвард «EARN уже есть» :571-577, только у победителя CAS).
  - `app/api/orders/route.ts:600-607` — redeemPoints при оформлении (нехватка → cancel-ветка Факта 1).
  - `app/api/loyalty/redeem/route.ts:44` — прямое списание по orderId.
  - `lib/loyalty.ts:405-409` — `profiles.loyalty_level` (recalcUserLevel) — фильтр `.eq("customer_id",…)` + `payment_status='succeeded'` (:389-393): checkout пишет `user_id`, а не `customer_id` → пересчёт уровня видит 0 заказов (битый потребитель факта).
- **Конфликт/риск:** два независимых входа в redeemPoints (checkout и /api/loyalty/redeem) с одинаковым дедупом; тип REFUND объявлен (loyalty.ts:79), но при возврате заказа бонусы НЕ отзываются (webhook refund не пишет REFUND-tx) — расхождение бонусного сальдо с деньгами.

## Факт 9: domain_events vs order_status_history — два журнала одного факта
- **Владельцы (кандидаты):** `domain_events` (таймлайн/ops, запись `lib/ops/events.ts:35-55`, UNIQUE dedup_key 0060) и `order_status_history` (audit переходов) — пересекаются на фактах «отменён», «статус сменился».
- **Писатели domain_events (order-факты):**
  - `app/api/checkout/route.ts:889`, `app/api/orders/route.ts:570`, `lib/personal-moments.ts:413` — `order.created` (три поверхности).
  - `app/api/payment/webhook/route.ts:487-492` — `order.paid`, ключ `order-paid:pay:{providerPaymentId}`; `app/api/orders/[id]/direct-payment/route.ts:170-176` — `order.paid`, ключ `order-paid-direct:{orderId}` (одно событие «оплачен», два разных ключа).
  - `order.cancelled`: `webhook:710-715` (`order-cancelled-auto:pay:{id}`), `cancel/route.ts:123-133` (`order-cancelled:{orderId}`), `orders/[id]/route.ts:288-294` PATCH (`order-cancelled:{orderId}` — тот же ключ, что cancel-роут).
  - `order.refunded`: `webhook:801-813` и `cancel/route.ts:190-203` — намеренно ОБЩИЙ ключ `order-refunded:refund:{providerRefundId}` (дедуп между поверхностями).
  - `order.partially_refunded`: `webhook:834-846`.
  - `order.status_changed`: `orders/[id]/route.ts:336-341` (PATCH, без dedup) и `lib/ops/lifecycle.ts:546-551` (движок) — дубль события при том же переходе; accept-роут (`accept/route.ts`) аналогичное событие НЕ пишет.
  - `order.payment_released`: только legacy-ветка крона `cron/escrow-release/route.ts:169-176` — быстрый RPC-путь (0037) событие НЕ пишет (асимметрия таймлайна).
  - Прочие: `direct-payment:224,275` (dispute), `orders/[id]/acceptance-check:60`, assign/handoff/reassign (`assign:320,334`, `handoff:93`, `reassign:113,196,208`), `complete:74`, `production/complete:75`, `personal-moments:283-495` (reconciliation), `ops/rules.ts:219,328`, `ops/risk-engine.ts:240,252`, `inventory.ts:198`.
- **Конфликт/риск:** факт «заказ отменён/статус сменился» пишется в ОБА журнала разными поверхностями с разными ключами; `order.status_changed` дублируется двумя статус-машинами, `order.paid` имеет два несовпадающих dedup-ключа (webhook vs direct) — сквозная дедупликация факта невозможна без нормализации ключей.

## Факт 10: escrow_accounts / эскроу-состояние
- **Владелец (кандидат):** де-факто `orders.payment_status` + `orders.escrow_released_at`; отдельная таблица `escrow_accounts` (0011:28-45, статус held|released|refunded) — **осиротевшая**.
- **Писатели:**
  - Серверных писателей НЕТ: ни одна API-поверхность не вставляет/не обновляет escrow_accounts.
  - Единственный потенциальный писатель — client-хук `lib/supabase/use-escrow.ts:95-108` (`useCreateEscrow` с supabaseAdmin в браузерном бандле), но хук нигде не импортируется (мертвый код).
  - Триггер `orders_release_escrow` (`0011:273-287`) — UPDATE `release_scheduled_at = now()+7d` при DELIVERED: единственная живая запись, и она про планирование, а не о состоянии денег.
  - Фактическое «эскроу» двигают: webhook (`escrow`, Факт 1) и cron/RPC (`released`, Факт 1/5) — мимо escrow_accounts.
- **Конфликт/риск:** конкуренция не писателей, а схем: таблица-конкурент существует, читается RLS-политиками (0011:216-224) и триггером, но не наполняется → эскроу-состояние канонизировано в orders, а escrow_accounts — мусорная/пустая поверхность (риск «двойного источника истины» при будущих доработках).

---

## Сводка: самые опасные пересечения
1. `orders.payment_status`: 6 писателей + битая запись `'failed'` вне enum (`orders/route.ts:619`, ошибка глотается) — заказ «зависает» в pending.
2. `payments.status='refunded'` без `refund_amount` из cancel-роута (`cancel/route.ts:172-175`) мимо RPC 0039 — несводимое состояние до webhook.
3. Двойной журнал фактов (domain_events ↔ order_status_history) с несовпадающими dedup-ключами по «оплачен/отменён/статус сменился» (Факт 9) — таймлайн и аудит расходятся.
