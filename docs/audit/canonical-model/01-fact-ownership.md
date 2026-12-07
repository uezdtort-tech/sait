# 01. Карта владельцев бизнес-фактов

> Критерий аудита: для каждого факта — ЕДИНСТВЕННЫЙ владелец (таблица/подсистема,
> которая определяет его значение). Все остальные записи факта — либо
> **производные представления** (пересчитываются из владельца), либо **журналы**
> (append-only фиксации), либо **снимки** (immutable в момент события).
> Доказательная база: `generated/*` (машинные реестры) + `drafts/money-order-writers.md`.

## 1. Словарь: три уровня фактов

| Уровень | Определение | Пример | Свойства |
|---|---|---|---|
| **Бизнес-факт** | Утверждение о мире, истинность которого устанавливается ровно одним действием | «Покупатель оплатил заказ N» | Имеет владельца-таблицу; изменяется CAS/идемпотентно |
| **Финансовый факт** | Подтверждённое движение денег (или подтверждённая невозможность движения) | «На платёж P подтверждено поступление 2 400 ₽» | Append-only журнал; дедуп по ключу операции провайдера; НИКОГДА не редактируется |
| **Производное представление** | Вычисляемое значение для чтения/UX | «Текущий баланс кондитера», «платёжный статус в карточке заказа» | Пересчитывается из фактов; может кэшироваться, но не источником истины |

Плюс два служебных вида записей:
- **Журнал (event log)** — `domain_events`: единственный таймлайн-источник, дедуп `dedup_key` (0060).
- **Снимок (snapshot)** — `order_items`, `metadata.pricing`, `metadata.personal_moment`,
  `negotiation_revisions(change_reason='accepted')`, `tariff_snapshot`: фиксация значений
  на момент события; не «живые» данные, переписывание запрещено.

## 2. Домен «Заказ и деньги» — факты и владельцы

| # | Бизнес-факт | Владелец (цель) | Сегодня пишут (file:line — из draft 3-a) | Конкуренция | Решение |
|---|---|---|---|---|---|
| 1 | Заказ создан | `orders` (INSERT checkout `/api/checkout`, legacy `/api/orders`) | 2 создателя, event `order.created` пишется только checkout → восстановлен reconcile'м | средняя | Оставить 2 пути входа, но событие писать оба пути одним хелпером |
| 2 | «Покупатель оплатил» | `payments.status='succeeded'` + **фин-факт** в `financial_ledger(payment_succeeded)` | webhook `payment/webhook/route.ts:345` (CAS), direct-payment `direct-payment/route.ts:162` (маршрут Б) | низкая | Два маршрута оплаты — допустимо: каждый владеет СВОИМ платежом; факт оплаты — ledger |
| 3 | «Деньги поступили (сумма)» | `financial_ledger` — append-only, `idempotencyKey` | webhook `:459` (`pay-succeeded:<paymentId>`), ledger-хелпер | низкая | Канон: ledger = единственный фин-факт; `payments` — операционная строка |
| 4 | `orders.payment_status` | **производное представление** (эхо статуса владельца) | 6 поверхностей: webhook `:345,671,792`, cancel `:179`, direct-payment `:162,266`, cron `:132`+RPC 0037, payment/create `:235` | **высокая** | Статус пишется ТОЛЬКО транзитором платежа (webhook/direct/cancel-refund). Заказ — потребитель. Отдельный статус `failed` вне enum (`orders/route.ts:619`) — битый writer, убрать |
| 5 | «Возврат подтверждён (сумма)» | `financial_ledger(refund_confirmed)` + агрегат `payments.refund_amount` через RPC `apply_yookassa_refund` (0039, дедуп по refund_id) | RPC 0039; **обход**: cancel `:172-175` ставит `status='refunded'` без суммы; reserve 0035; 3 reset в `payment/refund/route.ts:428,449,480` | **высокая** | Единственный писатель refund_amount/статуса — RPC 0039; cancel и refund-route не пишут статус сами, ждут webhook/RPC |
| 6 | «Эскроу выплачен кондитеру» | `financial_ledger(payout)` + `payouts` | RPC `release_escrow_order` (0037) vs legacy CAS-цикл `cron/escrow-release/route.ts:115-160` с ручной компенсацией | средняя | Legacy-ветку удалить после применения 0037 на проде; событие `order.payment_released` пишет ОБА пути (сейчас только legacy `:169`) |
| 7 | Баланс кондитера | **проекция** Σ(ledger) − Σ(выплаты) | RPC 0037 `:131-134`, legacy cron, `payouts/request:385,466`, `admin/payouts:365`, deduct/add RPC | **высокая** | `confectioners.balance` = материализованная проекция; писать только одним транзакционным RPC; сверка-джоба |
| 8 | Статус заказа (производственный) | `orders.status` + **две статус-машины** | PATCH-матрица `orders/[id]/route.ts:232-237` vs движок `lib/ops/lifecycle.ts:466-483`; обход `courier/assign:158-161` без CAS, webhook `:671`, `orders/route.ts:615-622` | **высокая** | Одна машина переходов (lifecycle) — единственный писатель; PATCH/courier вызывают её |
| 9 | История статусов | `domain_events` (единственный журнал) | 7 писателей `order_status_history` (webhook `:686`, cancel `:106`, PATCH `:263`, orders POST `:628`, accept `:117`, courier `:176`, lifecycle `:490`) + `order.status_changed` в domain_events дублируется | **высокая** | `order_status_history` — аудит-таблица БД, но таймлайн читает оба → рассинхрон. Цель: один журнал `domain_events`; status_history оставить как БД-аудит либо заменить view |
| 10 | Заявка на выплату | `payout_requests` (один создатель с резервом) | 2 создателя: `payouts/request:362` (с deduct) vs legacy `admin/payouts:206` (без списания, вечный pending); reject возвращает `admin/payouts:365` | средняя | Канон — payouts/request; admin-legacy путь вывести или привести к RPC |
| 11 | Прямой платёж (маршрут Б) | `direct_payments` + подтверждение в `direct-payment/route.ts` | статусы awaiting→confirmed/disputed/cancelled; отдельно от `payments` | низкая | OK; фин-факт маршрута Б НЕ в ledger (деньги мимо платформы) — держать только в direct_payments + domain_events |
| 12 | Эскроу-счёт | `escrow_accounts` (0011) | таблица-конкурент без серверного писателя; жив только триггер 0011 `:273-287`; клиентский `use-escrow.ts:95-108` — мёртв | **призрак** | Вывести из эксплуатации: эскроу-факт = `orders.payment_status='escrow'` + ledger |
| 13 | Бонусы/лояльность | `loyalty_transactions` + RPC add/deduct | webhook `:580-597` (award, dedup по наличию), RPC 0094 дедуп | низкая | OK: факт начисления — loyalty_transactions, dedup по (order_id,type) |
| 14 | Таймлайн заказа | `domain_events` | все подсистемы через `recordEvent` с dedup-ключами; но ключи разнятся (`order-paid:pay:` vs `order-paid-direct:`) | средняя | Единый контракт ключей: `<fact>:<provider>:<op-id>` (см. §4) |

## 3. Прочие домены — краткая карта владельцев

| Домен | Владелец факта | Проекции/журналы | Замечание |
|---|---|---|---|
| Идентичность | `auth.users` (Supabase) + `profiles` | `customer_profiles`, `courier_profiles` и 10+ роль-профилей — специализации | Профили-двойники держать с FK на profiles, не дублировать PII |
| Роли/доступ | `user_roles` | `role_permissions`, `permissions` | Один RBAC-источник; `is_active`-гварды единые |
| Каталог | `products` + `product_price_history` (см. 02) | `products.price` — проекция | Двойники: `product_images` (мёртв), `product_videos`, `product_slices`, `product_variants` — ревизия |
| Personal Moments | `negotiations` + `negotiation_revisions` | `orders.metadata.offerBinding/personal_moment` — снимки | `order_negotiations` (таблица-двойник) — не используется |
| Корзина/сохранённое | `cart_items` (client_ref), `product_favorites`, `favorite_confectioners`, `wishlist_items` | — | Три списка «избранного» — унифицировать семантику, не обязательно объединять |
| Производство | `order_production` + `capacity_reservations` | `order_production_checklist` | OK |
| Склад | `inventory_items` + `inventory_movements` (RPC atomic) | `inventory_write_offs`, `stock_movements` | `supplier_products`/`inventory_items` — раздельные контуры, не путать |
| Коммуникации | `chat_channels` + `chat_messages` | `chat_*` служебные | `chat_rooms`, `message_reactions` дублёры — ревизия |
| Уведомления | `notifications` (dedup 0060) | `push_subscriptions`, `notification_preferences` | OK |
| Контент/CMS | `cms_*` (+versions/audit) | `banners`, `nav_menu_items` (legacy?) | Ревизия дублей |
| Рецепты | `recipes` + `recipe_versions` | `recipe_purchases` (entitlement), `recipe_marketplace` | OK, но 12+ recipe_* таблиц — карту держать |
| Автоматизация | `scheduled_jobs`, `semaphores` | `domain_events` | OK |
| Логи платформы | `audit_log` / `app_error_events` | `audit_logs` — дублёр; `maintenance_log`/`maintenance_logs` — дублёры | Объединить пары |

## 4. Правила владения (вводятся целевой моделью)

1. **Один факт — один писатель.** Любое поле-статус имеет единственный
   транзитор; конкурентность арбитрируется CAS/уникальными индексами, а не
   «последняя запись wins».
2. **Деньги — только append-only.** Движение денег фиксируется в
   `financial_ledger` с idempotency-ключом по операции провайдера; балансы и
   статусы — производные.
3. **Журнал один.** Таймлайн = `domain_events`. Контракт dedup-ключа:
   `<fact>:<provider>:<op-id>` для провайдерских фактов, `<fact>:<entity-id>`
   для внутренних; статусные переходы (легитимно многократные) — без ключа.
4. **Снимки неизменяемы.** Снапшоты checkout (`order_items`, `metadata.*`,
   `negotiation_revisions`) не переписываются ни одним код-путём.
5. **Проекция не пишет себя.** Производные поля (`products.price`,
   `confectioners.balance`, `orders.payment_status`) обновляются только
   пересчётом из владельца (RPC/view/sync-job), прямые UPDATE запрещены
   (защита: триггер-стражи или удаление прав у app-роли).
6. **Междоменная связь — по ID + событию.** Подсистема-потребитель читает
   чужой факт через FK/реплику-проекцию и реагирует на `domain_events`,
   а не пишет чужую колонку.

## 5. Топ-5 рисков конкуренции (по убыванию опасности)

1. `orders/route.ts:619` пишет `payment_status='failed'` — значения нет в enum
   (0001) → апдейт молча падает, заказ остаётся оплачиваемым при «провальном»
   статусе. **Фикс без миграции: убрать writer / добавить статус в enum.**
2. Cancel-роут ставит `payments.status='refunded'` без `refund_amount` и мимо
   идемпотентного RPC 0039 → состояние «статус refunded, сумма 0» до прихода
   webhook. **Фикс: не писать статус, полагаться на RPC/webhook.**
3. Двойной журнал (domain_events ↔ order_status_history) с несовпадающими
   ключами — таймлайн/аудит расходятся, сквозная дедупликация невозможна.
4. Баланс кондитера пишут 4 поверхности + 2 RPC — потерянные апдейты уже
   компенсировались ручными циклами. **Фикс: проекция + единственный RPC.**
5. `products.price` перезаписывается и PATCH-роутом напрямую (мимо истории),
   и catch-up-синком — двоевластие цены. **Фикс: PATCH → `set_product_price`;**
   см. `02-catalog-pricing.md`.
