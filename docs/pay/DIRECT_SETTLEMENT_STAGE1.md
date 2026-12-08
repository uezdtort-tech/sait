# Этап 1: прямой расчёт сторон (Conditera не участник движения денег)

Дата: 2026-12-08. Модель владельца: **Conditera связывает физических лиц между
собой, но не становится участником движения денег и не берёт на себя функции
финансового посредника.**

## 1. Две независимые части модели

**Часть 1 — организатор взаимодействия.** Пожелания покупателя, предложение
кондитера, согласование состава и цены (Personal Moments / переговоры), заказ,
сроки, переписка, подтверждение готовности — всё это остаётся в приложении.

**Часть 2 — стороны рассчитываются напрямую.** Деньги поступают непосредственно
кондитеру, не на счёт Conditera; платформа не хранит средства, не формирует
общий баланс и не распределяет выручку.

## 2. Жизненный цикл заказа (Этап 1)

```
согласованная позиция → заказ → прямой расчёт сторон →
  → подтверждение получения → производство
```

1. **Заказ создаётся после согласования условий** (оба пути создания —
   `POST /api/checkout` и `POST /api/orders`).
2. **Покупатель видит сумму и данные кондитера** — реквизиты фиксируются
   снимком `direct_payments.destination_snapshot` на момент заказа.
3. **Стороны самостоятельно осуществляют расчёт** (банковский перевод по
   реквизитам; назначение платежа — `payment_purpose`).
4. **Покупатель может отметить, что оплатил** — `POST
   /api/orders/:id/direct-payment {action:"mark_paid"}` → статус
   `payment_claimed`. Это ЗАЯВЛЕНИЕ покупателя: `orders.payment_status`
   остаётся `pending`, заказ НЕ объявляется оплаченным.
5. **Кондитер подтверждает фактическое получение** — `action:"confirm"` →
   `confirmed`; только теперь `orders.payment_status`: `pending→succeeded`
   (CAS, только для direct-заказа).
6. **Только после подтверждения обеих сторон заказ переходит к производству** —
   гейты `PENDING→CONFIRMED` (PATCH и accept) требуют
   `direct_payments.status='confirmed'`; жизненный движок
   (`payment_confirmed_or_cash`) продолжает работать поверх `payment_status`.
7. **При расхождении статусов заказ остаётся на согласовании** —
   `action:"reject_claim"` (кнопка «Деньги не получены») возвращает
   `payment_claimed → awaiting_payment`; покупатель может проверить перевод и
   отметить оплату повторно (`claim_attempts` считает попытки).

Спор (`dispute`/`resolve_dispute`, админ) сохранён из 0093 для всех статусов,
включая `payment_claimed`.

## 3. Статус-машина direct_payments (0103 расширяет 0093)

```
awaiting_payment ──(mark_paid, покупатель)──▶ payment_claimed
payment_claimed  ──(reject_claim, кондитер)──▶ awaiting_payment   [расхождение]
awaiting_payment ──(confirm, кондитер)──────▶ confirmed          [производство]
payment_claimed  ──(confirm, кондитер)──────▶ confirmed
awaiting_payment|payment_claimed|confirmed ──(dispute)──▶ disputed
disputed ──(resolve_dispute, админ)──▶ confirmed | cancelled
```

## 4. Доказательство изоляции от старых финансовых триггеров

Отключать legacy в БД **не требуется** — изоляция структурная (аддитивность):

| Слой | Механизм |
|---|---|
| Код чекаута | Вызов `createPayment`, запись в `payments` и запись `payment_created` в журнал **удалены физически** из `POST /api/checkout` и `POST /api/orders` — новый жизненный цикл не создаёт provider-платежей. |
| Статус заказа | `orders.payment_status` direct-заказа живёт в `{pending, succeeded, cancelled}` — **никогда** `escrow`/`released`. На этом «молчит» вся старая машина: webhook срабатывает только по YooKassa-событиям (не создаются), cron `escrow-release` фильтрует `payment_status='escrow'`, заявки выплат CAS-фильтруют `released`, админ-выплаты требуют released+reserved. |
| БД (guard) | Триггер `trg_orders_direct_money_guard` (0103): запрет перевода direct-заказа в `escrow/released` и запрет установки `payout_reserved_at / payout_request_id / payout_transferred_at / escrow_released_at` и перезаписи `commission_rate_snapshot`. Даже вручную/багом/через RPC нельзя затянуть прямой заказ в контур платформы. |
| Легаси-входы | `POST /api/payment/create` и mock-confirm отклоняют direct-заказы (422). Public API методов оплаты (`/api/payment-methods`) возвращает `yookassa:false` на уровне приложения; `site_settings` не изменяются. |
| Скрипт-доказательство | `node scripts/verify/direct-settlement-isolation.mjs` — 49 статических проверок (I1…I8): отсутствие запрещённых вызовов, обязательные гейты, аддитивность миграции. Падает с exit 1 при регрессии. |

## 5. Что НЕ отключено (обязательство аддитивности)

- Функции `add_confectioner_balance` / `deduct_confectioner_balance` /
  `release_escrow_order` / `reserve_refund` / `apply_yookassa_refund` —
  не тронуты.
- Таблицы `payments`, `financial_ledger`, `confectioner_transactions`,
  `payout_requests`, эскроу-поля orders — не тронуты.
- Webhook YooKassa работает как прежде для ранее созданных платежей; для
  legacy-контура закрыта дыра подписки: добавлена ветка `refund.canceled`
  (refund-запись `processing/approved → rejected`, заказ не помечается
  возвращённым, журнал пишет lifecycle-запись amount 0 с дедупом по provider
  refund id; сверка с провайдером — статус `canceled`).

## 6. Инварианты целостности (сохранены из предыдущих этапов)

- Серверная проверка цены: пересчёт из БД (`price-version`, builder-pricing,
  серверная доставка, серверный промокод) — не изменён.
- Идемпотентность: `Idempotency-Key` чекаута + `uq_orders_idempotency` +
  23505-recovery — не изменены; действия прямого платежа — CAS-переходы,
  `UNIQUE(order_id)`, мягкие `already*`-ответы на повторы.
- Связь с корзиной: очистка `cart_items` по `client_ref` + владение
  `user_id` после успешного создания заказа (теперь — всегда, без условия
  об успехе провайдера).
- Повторные действия: конкурентные переходы дают 409; повторы того же
  действия — идемпотентны.

## 7. Миграция 0103 (аддитивная)

- `direct_payments.status`: + `payment_claimed` (расширение CHECK, замена 4-значного 0093).
- Новые колонки: `claimed_at, claim_note, claim_attempts, rejected_at, reject_reason`.
- Guard-триггер `trg_orders_direct_money_guard` + функция
  `orders_direct_money_guard()` (см. §4).
- Откат: `DROP TRIGGER trg_orders_direct_money_guard ON public.orders; DROP
  FUNCTION public.orders_direct_money_guard();` (колонки декоративные, можно
  оставить; CHECK вернуть на 4 статуса 0093).

## 8. Что остаётся на этап 2+ (осознанные ограничения)

- Банковская сверка отметки покупателя (мatching по выписке кондитера) —
  сейчас только заявления сторон.
- Самообслуживаемые возвраты прямых платежей — решаются спором/чатом;
  платформа денег не возвращает по определению модели.
- Разгрузка/архивация legacy-контура YooKassa (отключение функций, очистка
  переключателей) — отдельным согласованием, когда legacy-платежи будут
  закрыты.
