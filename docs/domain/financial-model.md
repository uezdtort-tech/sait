# Финансовая модель Conditera — канонический документ

> Версия: 2.0 (глубокая редакция). Дата: 2026-12-01.
> Статус: канон. Все денежные правила платформы описываются здесь; при расхождении
> кода и документа — фиксируется OI-fin-* в §17 и устраняется в коде.
> Числовая модель / бизнес-план: см. `docs/domain/financial-plan.md`.

---

## 0. Источники-канон (что читал документ)

| Правило | Канон в коде | Примечание |
|---|---|---|
| Ставки комиссии по тарифам | `src/lib/confectioner-tariff.ts` → `TARIFF_RATES` | используется checkout'ом для снапшота заказа |
| Полные тарифные планы (комиссия + эквайринг + monthly) | `src/lib/finance.ts` → `TARIFFS` | витрина/аналитика; см. расхождение OI-fin-1 |
| Расчёт комиссии/выплаты | `src/lib/finance.ts` → `calculateCommission`, `calculateConfectionerPayout` | |
| Налоги (НПД/УСН/ОСНО/НДФЛ) | `src/lib/finance.ts` → `NPD`, `USN`, `OSNO`, `calculateTaxByLegalStatus` | |
| Эскроу | `src/lib/finance.ts` → `ESCROW` (24 ч) + `PaymentStatus.escrow|released` + `orders.escrow_released_at` | |
| Доставка | `src/lib/finance.ts` → `DELIVERY`, `calculateDelivery` | |
| Лояльность | `src/lib/loyalty-config.ts` (`LEVELS`, `POINTS_PER_RUBBLE`, `MAX_REDEMPTION_PERCENT`…) | |
| Снапшот заказа | `orders.tariff_snapshot`, `commission_rate_snapshot`, `legal_status_snapshot` | инвариант: заполняется ТОЛЬКО из approved-кондитера, иначе null → дефолт 15% |
| Выплаты | `src/app/api/payouts/request/route.ts` + `payout_requests` + `confectioner_transactions` | батч ≤ 50 заказов, 2FA, clamp≥0 |
| Append-only журнал | миграция `0063a_financial_ledger.sql` → `financial_ledger` | знаки: «+» платформе, «−» возврат клиенту |
| Возвраты | `refunds` + RPC `reserve_refund` / `apply_yookassa_refund` / `release_escrow_order` (0041/0063a) | |
| Рецепты | `recipe_marketplace.royalty_rate|base_price` + `recipe_purchases` (0072) + `src/lib/recipes/entitlement.ts` (комиссия 10%) | CHECK `royalty+commission ≤ price_paid` |
| Лояльность-константы и-settings | `SiteSetting`: `tariff_start_commission=15`, `tariff_profi_commission=10`, `tariff_premium_commission=5`, `yookassa_commission=2.5`, `escrow_hold_hours=24` | в `src/lib/mock-data-cms.ts` — дефолты витрины |
| Франшиза | `franchisee_profiles.royalty_rate` (модель есть, экономика не задана — OI-fin-9) | |
| Сертификаты | `gift_certificates` (amount, remaining_amount, expires_at) | |
| Промокоды | `promo_codes` (percent/fixed, maxDiscountRub, confectionerId) | правило финансирования §10 |
| Подписки на торты | `cake_subscriptions` (discountPercent=15, pricePerDelivery, рекуррентный YooKassa) | |

Соглашение о валюте: **все суммы в целых рублях** (канон money-path 0034: «целые рубли»).
Копейки появляются только в `recipe_purchases` (NUMERIC(10,2)) и `financial_ledger.amount` (numeric).

---

## 1. Принципы

1. **Snapshot-паттерн.** Тариф и ставка комиссии фиксируются на заказе в момент
   создания (`commission_rate_snapshot`). Изменение ставки тарифа не задним
   числом пересчитывает прошлые заказы.
2. **Fail-open только для снапшота, fail-closed для денег.** Если кондитер не
   approved / не найден — снапшоты `null`, заказ создаётся, выплата считается по
   дефолту 15%. Но выдача денег (payout/entitlement/escrow-release) происходит
   только после серверного подтверждения платежа (webhook) и при 2FA.
3. **Append-only.** `financial_ledger` не переписывается; коррекции — новая запись
   `adjustment`. Балансы (`confectioners.balance`) движутся отдельными
   компенсирующими операциями с `confectioner_transactions.balance_after`.
4. **Идемпотентность.** Checkout — `Idempotency-Key`; ledger — уникальный
   `idempotency_key` (23505 → no-op); entitlement — `UNIQUE(recipe_id, buyer_id)`;
   webhook YooKassa — CAS-победа по статусу платежа.
5. **Прозрачность участнику.** Кондитер видит разложение каждой выплаты:
   валовая сумма → комиссия платформы → эквайринг → налог → чистыми.
6. **Разделение финансирования скидок** (§10): чьи промо — тот и платит;
   бонусные баллы по умолчанию уменьшают `order.total` пропорционально для всех.

---

## 2. Карта денежных потоков

```
                     ┌──────────────────────────────────────────────┐
                     │                YooKassa (эквайринг)           │
                     │  удерживает 2.5% (канон TARIFFS.yookassa)     │
                     └───────▲───────────────────────────┬──────────┘
                             │ payment (карта/СБП)       │ settlement на р/с платформы
   Клиент ── заказ ──▶  ПЛАТФОРМА (ООО, агентская схема по договору оферты)
                             │
        ┌────────────────────┼───────────────────────┬────────────────────┐
        ▼                    ▼                       ▼                    ▼
  Эскроу 24 ч          Комиссия платформы       Выплата кондитеру     Доставка
  (PaymentStatus.escrow  (commission_rate_        (payout_requests →    (клиент платит
   → released после      snapshot × total)        card/sbp/bank,        delivery_cost;
   DELIVERED+24h)                                 батч ≤50, 2FA)        курьер — его доля)
        │
        ├─ при CANCELLED/REFUNDED → reserve_refund → YooKassa refund → refund_confirmed
        └─ НПД-отчёт кондитера (tax_reports) — кондитер платит налог сам (модель А)
           или платформа как налоговый агент НПД (модель Б, OI-fin-5)
```

Участники: покупатель; кондитер (NPD/IP/OOO/ФЛ); платформа; эквайринг (YooKassa);
курьер (собственный/самовывоз/партнёр — модель не закреплена, OI-fin-12);
налоговая (НПД через «Мой налог»); авторы рецептов/уроков; франчайзи; рекламодатели (будущее).

---

## 3. Линии монетизации (полный реестр)

№ | Линия | Формула выручки | Поля-источники | Статус
--|---|---|---|---
R1 | Комиссия заказов | `total × commission_rate_snapshot` | `orders.total`, `orders.commission_rate_snapshot` | **реализована**
R2 | Абонентские тарифы | `Σ monthly(tariff)` по активным подпискам | `confectioners.tariff` ( таблицы подписки тарифа нет — REC-fin-2) | частично (списание не автоматизировано)
R3 | Продажа рецептов | `price_paid × 10%` (комиссия платформы) | `recipe_purchases.commission_amount` | **реализована** (остаток 85% не аллоцирован — OI-fin-3)
R4 | Уроки/мастер-классы | `lesson.price × X%` | `lesson_enrollments.paid/payment_id` | платёж есть, ставка X не задана (предлагаем 10%, OI-fin-4)
R5 | Платное продвижение | бюджет акции / прайс слота | `promotions.promotion_budget`, `promoted_until`, `is_promoted` | поля есть, биллинга нет (REC-fin-3)
R6 | Подписка «торт каждый месяц» | `price_per_delivery × 15%-скидка… комиссия по тарифу` | `cake_subscriptions` | рекуррентные платежи YooKassa, комиссия как R1
R7 | B2B/опт | комиссия с оптовой корзины | `wholesale_prices`, `recurring_orders` | схемы нет (OI-fin-10)
R8 | Доставка (маржа) | `delivery_cost − выплата курьеру` | `orders.delivery_cost` | ставка курьера не задана (OI-fin-12)
R9 | Подарочные сертификаты | float + breakage | `gift_certificates.remaining_amount` | продажи есть, breakage-политика нет (§10.4)
R10 | Франшиза | `паушальный взнос + royalty_rate × GMV региона` | `franchisee_profiles.royalty_rate` | модель есть, ставки не заданы (OI-fin-9)
R11 | Реклама брендов (ингредиенты, техника) | фикс/CPM | — | не реализована (V2)
R12 | API/B2B-доступ | `monthly(BUSINESS)` включён | `TARIFFS.BUSINESS.benefits` | заявлен в тарифе

Целевой микс выручки (24 мес, базовый сценарий): R1 ≈ 80%, R2 ≈ 8%, R8 ≈ 7%, R3–R9 ≈ 5%.
Правило: **R1 — ядро; R2/R5 — маржинальные ускорители; R8 — сервисная нулевая/слабоминусовая маржа до M12.**

---

## 4. Тарифная сетка и комиссии

### 4.1 Канонические ставки (`TARIFF_RATES`, применяются к заказам)

| Тариф | Комиссия платформы | Эквайринг (с кондитера) | Итого с кондитера | Monthly | В снапшоте заказа |
|---|---|---|---|---|---|
| START | 15% | 2.5% | 17.5% | 0 ₽ | да |
| BASIC | **15%** (`confectioner-tariff.ts`) ⚠ | 2.5% | 17.5% | 490 ₽ | да |
| PROFI | 10% | 2.5% | 12.5% | 990 ₽ | да |
| PREMIUM | 5% | 2.5% | 7.5% | 2990 ₽ | да |
| BUSINESS | 8% | 2.5% | 10.5% | 4990 ₽ | да |
| дефолт (снапшот null) | 15% | 2.5% | 17.5% | — | — |

⚠ **OI-fin-1 (инцидент согласованности):** `finance.ts TARIFFS.BASIC.commission = 12%`,
`confectioner-tariff.ts TARIFF_RATES.BASIC = 15%`. Заказы считают по второй
(канон — снапшот), витрина показывает первую. Продавец видит 12%, платёж идёт 15%.
**Исправление:** унифицировать на 12% (BASIC платит 490 ₽/мес — ставка 15% делает
тариф бессмысленным относительно бесплатного START). До исправления — запрет
продажи BASIC в UI.

### 4.2 Инварианты тарифной математики

- Комиссия считается от `order.total` **включая** доставку и **за вычетом**
  скидок (промокод + бонусное погашение), т.к. `total = subtotal + delivery_cost − discount`
  (`src/app/api/checkout/route.ts`, строка расчёта) и payout-математика идёт от
  `total`. **REC-fin-1:** исключить доставку из базы комиссии (индустриальный
  стандарт; доставочная маржа нулевая — кондитер не должен платить 15% за доставку).
- Округление: `Math.round(amount × rate)` — на заказе ≤ 0,5 ₽ погрешности в пользу платформы.
- Смена тарифа в середине месяца: применяется к **новым** заказам (snapshot);
  уже созданные заказы — по старому снапшоту.
- Payout на заказе: `payout_i = total_i − commission_i − yookassaFee_i`, clamp ≥ 0
  (payout-route логирует clamp-события).

### 4.3 Лестница «когда какой тариф выгоден» (безубыточные точки апгрейда)

Переход X→Y окупается, когда `Δкомиссия × GMV_мес > Δmonthly`:

| Переход | Δ monthly | Δ комиссии | Окупается при GMV/мес | ≈ заказов (AOV 3000) |
|---|---|---|---|---|
| START→BASIC | 490 ₽ | 3 п.п. (если 12%) | 16 300 ₽ | 5,4 |
| BASIC→PROFI | 500 ₽ | 2 п.п. | 25 000 ₽ | 8,3 |
| START→PROFI | 990 ₽ | 5 п.п. | 19 800 ₽ | 6,6 |
| PROFI→PREMIUM | 2000 ₽ | 5 п.п. | 40 000 ₽ | 13,3 |
| PROFI→BUSINESS | 4000 ₽ | 2 п.п. | 200 000 ₽ | 66,7 |

Вывод для воронки: стимулировать апгрейд на 6–15 заказах/мес (PROFI→PREMIUM),
BUSINESS продаётся только крупным ателье/командам (плюс API, команды, менеджер).

---

## 5. Математика заказа (эталонный walkthrough)

Вход: товары `subtotal = 2700 ₽`, доставка `delivery_cost = 300 ₽`
(≥3000 ₽ была бы бесплатной — см. §11), промокод платформы −10% (cap 300 ₽) →
`discount = 270 ₽`, бонусов нет. Тариф кондитера START.

```
F1. total          = subtotal + delivery_cost − discount        = 2700 + 300 − 270 = 2730 ₽
F2. commission     = round(total × 0.15)                        = 410 ₽
F3. yookassa_fee   = round(total × 0.025)                       = 68 ₽
F4. payout_gross   = total − commission − yookassa_fee          = 2252 ₽
F5. НПД (физлицо-покупатель, вычет исчерпан)                    = round(2252 × 0.04) = 90 ₽
F6. payout_net     = payout_gross − tax                         = 2162 ₽   (баланс кондитера)
F7. платформа net  = commission                                 = 410 ₽ (до своих расходов)
```

Проверка сошождения: `2730 = 410 + 68 + 2252`. Эквайринг **удерживается с
кондитера** (pass-through), не является расходом платформы (§14, P&L).

Погашение бонусами: `bonus_discount_rub ≤ 50% × total` (`MAX_REDEMPTION_PERCENT`);
каждый списанный балл = 1 ₽; списание уменьшает `total` → пропорционально
уменьшает и комиссию, и выплату (правило §10.2).

Торг (`order_negotiations`): `proposed_price` после acceptance заменяет
subtotal ДО расчёта total; комиссия по-прежнему от итогового `total`.

---

## 6. Эскроу (холдирование)

| Параметр | Значение | Канон |
|---|---|---|
| Срок холда | 24 ч после доставки/выдачи | `ESCROW.holdHours`, SiteSetting `escrow_hold_hours` |
| Статусы | `succeeded → escrow → released` | `PaymentStatus` |
| Фиксация релиза | `orders.escrow_released_at` | |
| Спор/отмена | релиз блокируется, запускается refund-процесс (§8) | |

События в `financial_ledger` (знаки: + платформе, − клиенту):
`payment_created → payment_succeeded → (escrow internal, не ledger-событие)
→ refund_requested / refund_sent / refund_send_failed / refund_confirmed / adjustment`.

Флоат: в любой момент на счетах платформы «висит» ≈ GMV × 24ч/30д ≈ 3–4% месячного
GMV (1 день оборота). Это **обязательство агентской схемы**, не выручка.
Юридическое оформление — OI-fin-6 (агент по 1005 ГК, не банковский эскроу).

---

## 7. Выплаты кондитеру (payouts)

Жизненный цикл: `pending → approved → processing → completed` / `rejected`
(причина обязательна). Канал: `card | sbp | bank`.

Правила (канон `src/app/api/payouts/request/route.ts`):

1. Заявка собирает **батч ≤ 50** исполненных заказов (`MAX_ORDERS_FOR_PAYOUT`),
   у каждого `payment_status = released` и не включённых в прошлые выплаты.
2. Требуется **2FA**-подтверждение (`two_factor_challenges`).
3. Сумма заявки = Σ payout_i (§4.2) с clamp ≥ 0 по каждому заказу.
4. Баланс: `confectioners.balance` резервируется при заявке; при reject —
   возврат через RPC `add_confectioner_balance` + компенсирующая
   `confectioner_transaction` (тип `payout`/`refund`, `balance_after` обязателен).
5. Полный audit — `financial_audit_logs` (кто, что, сумма, IP).

**REC-fin-4 (регламент):** минимальная сумма выплаты 1000 ₽; SLA обработки
T+1 рабочий день после завершения окна эскроу; автозаявка каждые 24 ч для
баланса ≥ 1000 ₽ (сейчас — только ручная). Минимум и SLA — OI-fin-7.

---

## 8. Возвраты, споры, чарджбэки

- `refunds.status`: `requested → approved → processing → completed` / `rejected`;
  каналы RPC: `reserve_refund` (заморозка доли кондитера) → `apply_yookassa_refund`
  → `refund_confirmed` в ledger.
- Частичный возврат: entitlement рецепта **сохраняется**, если возврат < 100%
  (канон Q-3.1).
- Кто несёт эквайринг при возврате: YooKassa не возвращает комиссию эквайринга.
  Канон (предлагаем закрепить): **плата возвращается клиенту полностью; эквайринг
  возврата (≈2.5% суммы) делится пропорционально доле стороны в сумме заказа**
  (платформа теряет свою комиссию, кондитер — свою выплату). OI-fin-8 — подтвердить
  или назначить кондитеру (не рекомендуется: провоцирует споры).
- Целевой refund rate: ≤ 3% GMV; > 5% два месяца подряд — режим «повышенного
  холда» 72 ч для проблемного кондитера (REC-fin-5).
- Чарджбэк: резерв 0.2% GMV в P&L (`financial-plan.md` §5); при споре платформа
  предоставляет evidence из `orders`, `order_tracking`, чатов.

---

## 9. Налоги кондитера и роль платформы

| Статус | Ставка | Лимиты/детали | Канон |
|---|---|---|---|
| НПД (самозанятый) | 4% физлицо / 6% юрлицо; вычет 10 000 ₽ → 3%/4% | доход ≤ 2.4 млн ₽/год | `NPD`, `calculateNPD` |
| ИП УСН «Доходы» | 6% | взносы 53 400 ₽/год (2026) + 1% с дохода > 300 тыс. ₽ | `USN`, `calculateIP` |
| ИП/ООО УСН «Д−Р» | 15% | база = доход − расходы | `calculateIP/ООO` |
| ООО ОСНО | НДС 20% + прибыль 20% | счёт-фактура доступен | `OSNO` |
| ФЛ (не рекомендован) | НДФЛ 13% | разовые продажи ≤ 600 тыс. ₽ | `LEGAL_STATUS_INFO.PHYSICAL` |

Модель А (текущая, канон): **кондитер платит налоги сам**; платформа даёт
`tax_reports` (income/expenses/tax по периоду, режиму) и `insurance_contributions`
(пенсион/мед/соц), `business_expenses` (категории ingredients/equipment/marketing/
logistics/taxes/other).

Модель Б (будущее, OI-fin-5): платформа — **налоговый агент НПД** (п.6 ст.15
422-ФЗ): удерживает 4/6% при выплате и передаёт в «Мой налог». Требует: смену
оферты, хранение чеков, но резко упрощает жизнь 80%+ кондитеров (НПД-доминант).
До решения — в UI не обещать «мы платим налог за вас».

54-ФЗ: чек пробивается эквайрингом/платформой по каждой операции — проверить в
настройках YooKassa (OI-fin-11). 115-ФЗ: KYC через `organization_verifications`
(approved-only в выплату).

---

## 10. Промо, бонусы, сертификаты (кто платит за скидку)

### 10.1 Промокоды (`promo_codes`)
- `confectionerId != null` → **промокод кондитера**: скидка полностью за его счёт
  (уменьшает его выплату через уменьшение total).
- `confectionerId = null` → **промокод платформы**: за счёт платформы. Сейчас
  канон общий `total = subtotal + delivery − discount` делит скидку
  пропорционально между всеми. **REC-fin-6:** вести компенсацию
  `adjustment`-записью в ledger платформы кондитеру на его долю скидки
  `(payout_share = payout_i / total_i)`, иначе платформа-спонсированные акции
  незаметно субсидируются кондитерами.

### 10.2 Бонусные баллы (loyalty)
- Начисление: `points = floor((amount/100 + amount×cashback_уровня) × multiplier)`
  (BRONZE 1%/×1; SILVER 3%/×1.2 от 5 000 ₽; GOLD 5%/×1.5 от 15 000 ₽; PLATINUM 10%/×2 от 50 000 ₽).
- Погашение: балл = 1 ₽, ≤ 50% заказа, экспирация 12 мес (`loyalty_transactions.expires_at`).
- Экономика: базовое начисление ≈ 1–2% GMV; фактическая стоимость =
  погашение × доля стороны. Сквозная стоимость для платформы ≈ 0.10–0.15% GMV
  (п. `financial-plan.md` A-15); «рыночная» альтернатива (платформа полностью
  финансирует свои баллы, кондитеру компенсация) — +0.9–1.1% GMV расходов
  (выбор в OI-fin-14, влияет на EBITDA ~±400 тыс ₽/мес на M24).

### 10.3 Акции кондитера (`promotions`)
Собственные акции кондитера — всегда за его счёт (его цена). `is_promoted /
promoted_until / promotion_budget` — платное размещение: прайс-лист REC-fin-3
(старт: 990 ₽/7 дней буст в категории, 2990 ₽/7 дней на главной города;
потолок частоты — не более 1 активного буста на кондитера).

### 10.4 Сертификаты (`gift_certificates`)
Продажа = обязательство (отложенная выручка). Использование — выручка у
кондитера/платформы по факту. Breakage (неиспользованные/просроченные):
признавать выручкой платформы после 12 мес; план-факт: закладываем 20% breakage
(`financial-plan.md` A-16). `remaining_amount` поддерживает частичное погашение.

---

## 11. Доставка

`DELIVERY = { baseCost: 300, freeFrom: 3000, expressCost: 600, perKm: 15, extendedPerKm: 25 }`.

- Бесплатно: `orderAmount ≥ 3000 ₽` и в зоне (`inZone`).
- Вне зоны: `300 + км × 25 ₽`.
- Экспресс: 600 ₽.
- `promoFreeDelivery` обнуляет доставку — спонсор правила определяется по
  владельцу промокода (§10.1).
- Экономика платформы: `delivery_cost − выплата курьеру`. Ставка курьера не
  закреплена (OI-fin-12). Рабочее допущение плана: платформе остаётся ~50 ₽ с
  доставки (300 − 250), 60% заказов с платформенной доставкой → ~0.5–1.0% GMV
  выручки. До M12 цель — не маржа, а покрытие.

---

## 12. Контентные линии (рецепты, уроки)

### 12.1 Рецепты (реализовано)
- Серверная цена `recipe_marketplace.base_price` (клиентская цена игнорируется, ПР-1).
- Покупка: `orders(type='recipe', total=base_price, confectioner_id=author_id)` →
  YooKassa → webhook (CAS) → `grantEntitlement` → `recipe_purchases`:
  `royalty_amount = price × royalty_rate` (автору),
  `commission_amount = price × 10%` (платформе, `PLATFORM_COMMISSION_RATE`),
  CHECK `royalty + commission ≤ price_paid`, `UNIQUE(recipe_id, buyer_id)`,
  частичный возврат сохраняет доступ, полный — отзывает.
- ⚠ **OI-fin-3 (критично):** `royalty_rate` дефолт = **0.05** (`route.ts`: `?? 0.05`),
  валидация 0..1. При 0.05 автор получает 5%, платформа 10%, а **85% суммы не
  аллоцированы никем** (висят на платформе без трассировки выплаты автору).
  Требуется решение: (а) роялти = доля автора, дефолт 0.85–0.90, остаток 0
  (комиссия 10% от цены), либо (б) явная третья сторона. До решения — покупки
  платных рецептов не запускать в прод (риск несправедливой выплаты).

### 12.2 Уроки (частично)
`confectioner_lessons.price`, `lesson_enrollments.paid/payment_id` — платёж
проходит, но ставка платформы не задана. Предлагаем 10% (OI-fin-4), тем же
контуром ledger (новые entry_type не нужны — в metadata `kind: lesson`).

---

## 13. Франшиза

`franchisee_profiles`: `region`, `royalty_rate`, `status`.
Экономика (предложение, OI-fin-9): паушальный взнос 150–300 тыс ₽ за город
< 1 млн населения, роялти 6–8% от **net revenue франчайзи** (его комиссионные
сборы + подписки региона), минимальный гарантированный платёж 15 тыс ₽/мес
(защита от «спящих» франчайзи). Рекуррентный биллинг — через YooKassa
автоплатежи (как `cake_subscriptions`).

---

## 14. KPI-панель (формулы для дашборда)

| KPI | Формула | Источник |
|---|---|---|
| GMV | `Σ orders.total (status COMPLETED/DELIVERED, period)` | orders |
| Net Revenue (Take) | `Σ commission (orders) + Σ подписки + Σ рецепты commission_amount + маржа доставки` | orders + ledger + recipe_purchases |
| Take rate | `Net Revenue / GMV` | — |
| Payout coverage | `Σ payouts completed / Σ payout_gross eligible` | payout_requests, orders |
| Refund rate | `Σ refunds.completed.amount / GMV` | refunds |
| Escrow age | `p75 (now − escrow_released_at − delivered_at)` | orders.escrow_released_at |
| Payout TAT | `p50 (processed_at − created_at)` | payout_requests |
| Доля эскроу-флоата | `Σ unreleased payments / GMV_30d` | payments |
| ARPU кондитера (net) | `Net Revenue / активные кондитеры` | orders |
| LTV покупателя | `AOV × заказы_за_жизнь × take_rate × (1 − refund)` | orders когортно |
| CAC payback | `CAC / (вклад_заказа)` | план §4 |

Каждая формула должна считаться из ledger/базы без ручной правки; расхождение
`Σ ledger` с банковской выпиской = P0-инцидент (reconciliation, скрипт
`scripts/reconcile-payments.ts`).

---

## 15. Матрица трассировки «правило → код → БД»

| Правило | Код | БД |
|---|---|---|
| Ставка комиссии заказа | `loadConfectionerOrderSnapshot` | `orders.commission_rate_snapshot` |
| Дефолт 15% при null | `DEFAULT_COMMISSION_RATE` | — |
| Эквайринг 2.5% | `TARIFFS.*.yookassa` | SiteSetting `yookassa_commission` |
| Эскроу 24ч | `ESCROW.releaseAfter` | `orders.escrow_released_at`, `payments.status` |
| Пayout clamp ≥0 | payout route (breakdown) | `confectioner_transactions.metadata` |
| Батч ≤50 | `MAX_ORDERS_FOR_PAYOUT` | payout_requests.batch (metadata) |
| Ledger знаки/типы | 0063a CHECK | `financial_ledger.entry_type`, `amount` |
| Рецепты 10% | `PLATFORM_COMMISSION_RATE` | `recipe_purchases.commission_amount` |
| Роялти автора | `royalty_rate ?? 0.05` ⚠ | `recipe_purchases.royalty_amount` |
| Лояльность | `loyalty-config.ts` | `loyalty_transactions` |
| Скидки в total | checkout route | `orders.discount`, `bonus_discount_rub`, `promo_discount` |
| НПД вычет 10к | `calculateNPD` | `tax_reports` |
| Взносы ИП 53400 | `USN.ipFixedContributions` | `insurance_contributions` |
| Франшиза | — | `franchisee_profiles.royalty_rate` |
| Подписка торта −15% | `cake_subscriptions.discount_percent` | `cake_subscriptions.price_per_delivery` |

---

## 16. Инварианты и анти-фрод (финансы)

1. Никакой выплаты без `payment_status ∈ {released}` и approved-верификации.
2. Каждая проводка баланса имеет компенсирующую `confectioner_transactions` запись.
3. Идемпотентность: checkout / webhook / payout / refund / entitlement — все с ключами.
4. Rate-limit платёжных эндпоинтов (`RATE_LIMITS.payment`).
5. Изменение ставок комиссии — только через снапшот-механику + запись в
   `financial_audit_logs` (кто поменял SiteSetting `tariff_*_commission`).
6. `payout` и `refund` не могут исполняться одним и тем же токеном кондитера —
   только админ/сервис (RBAC-матрица ролей).

---

## 17. Открытые вопросы (OI-fin) и рекомендации (REC-fin)

**OI — требуются решения владельца:**

| ID | Вопрос | Риск если отложить |
|---|---|---|
| OI-fin-1 | BASIC: 12% или 15%? (finance.ts vs confectioner-tariff.ts) | скрытое удержание 15% при обещанных 12% |
| OI-fin-3 | Рецепты: дефолт роялти 5% и неаллоцированные 85% — кому? | несправедливые выплаты авторам, юр. риск |
| OI-fin-4 | Ставка платформы на уроки (предлагаем 10%) | нет биллинг-правила |
| OI-fin-5 | Платформа = налоговый агент НПД (модель Б)? | регуляторный/UX вопрос |
| OI-fin-6 | Юр. оформление удержания средств (агент 1005 ГК vs эскроу-счёт) | 115-ФЗ/лицензирование |
| OI-fin-7 | Мин. сумма выплаты (предлагаем 1000 ₽) и SLA T+1 | микровыплаты съедают комиссию |
| OI-fin-8 | Аллокация эквайринга при возврате | споры с кондитерами |
| OI-fin-9 | Параметры франшизы (паушальный, роялти, минимум) | нет договора |
| OI-fin-10 | Экономика B2B/опта (комиссия, отсрочка) | сегмент без правил |
| OI-fin-11 | Чеки 54-ФЗ в контуре YooKassa — кто эмитент | штрафы |
| OI-fin-12 | Модель курьера и ставка выплаты курьеру | маржа доставки не определена |
| OI-fin-13 | Ставка эквайринга по контракту YooKassa (2.5% — допущение; СБП 0.4–0.7%) | P&L чувствителен (±0.5 п.п. = ±170 тыс ₽/мес на M24) |
| OI-fin-14 | Финансирование бонусов: сквозное (текущее) или платформенное | EBITDA ±400 тыс ₽/мес на M24 |

**REC — рекомендации к реализации:**

| ID | Рекомендация |
|---|---|
| REC-fin-1 | Исключить доставку из базы комиссии (`commission = round((total − delivery_cost) × rate)`) |
| REC-fin-2 | Таблица `tariff_subscriptions` (биллинг monthly, автосписание YooKassa, грейс 3 дня) |
| REC-fin-3 | Прайс-лист продвижения: 990 ₽/7д категория; 2990 ₽/7д главная города |
| REC-fin-4 | Автопayout-заявка раз в 24 ч при балансе ≥ 1000 ₽ |
| REC-fin-5 | Повышенный холд 72 ч при refund rate > 5% (2 мес) |
| REC-fin-6 | `adjustment`-компенсации кондитерам за платформенные промо |
| REC-fin-7 | Единый источник тарифных констант: импорт `TARIFF_RATES` в `finance.ts` (устранить дубль) |
| REC-fin-8 | Перевод части acquiring на СБП (0.4–0.7%) — экономия до 40% комиссии эквайринга |
| REC-fin-9 | Лимитная сетка «стоп-фактур»: авто-пауза кондитера при 0% выполненных заказах 14 дней |

---

*Следующий документ: `financial-plan.md` — допущения, юнит-экономика, P&L 24 мес,
сценарии, чувствительность, breakeven.*
