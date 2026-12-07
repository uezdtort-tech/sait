# 03. Каноническая ER-модель (целевая)

> Построена ПОСЛЕ реестров (не по названиям таблиц): владельцы определены по
> фактическим писателям (`generated/app-access-registry.md`, drafts).
> Формат домена: канонические сущности (владельцы фактов) → связи → проекции/
> журналы → что делаем (оставить / объединить / вывести / переопределить).
> Полный список 265 таблиц и их реальное использование — в `generated/db-inventory.md`.

## 0. Доменная карта (14 доменов)

```
Identity ─┐
          ├─ Catalog & Pricing ── Personal Moments ── Orders ─┬─ Payments & Ledger ── Payouts
Roles ────┘        │                                          ├─ Production & Capacity
                   └── Saved positions (cart/favorites)        ├─ Inventory & Supply
Comms (chat/notifications) ── Content/CMS ── Recipes ── Automation/Ops ── Platform logs
```

## 1. Identity & Roles

**Владельцы фактов:** `auth.users` (Supabase, не наш домен) · `profiles` ·
`user_roles`.

- `profiles` — единственная PII-карточка пользователя (name, phone, avatar_url,
  настройки). Роль-специализации (`customer_profiles`, `courier_profiles`,
  `confectioners`, `supplier_profiles`, `moderator_profiles`, …) — расширения
  с FK на profiles/user_id, **не дублируют** имя/телефон.
- `user_roles` — единственный RBAC-источник (0001/0074); `role_permissions`,
  `permissions` — матрица; `oauth_identity_links`, `refresh_tokens`,
  `password_reset_tokens`, `two_factor_challenges` — auth-инфраструктура.

**Действия:** оставить структуру; унифицировать проверку ролей (единый
role-guards); ревизия «профильных» таблиц на дублирование PII.

## 2. Catalog & Pricing (см. 02-catalog-pricing.md)

**Владельцы фактов:** `products` · `product_price_history` (цена-факт) ·
`fillings` · `builder_config` · `product_categories` · `product_media` ·
`product_reviews`.

- `products.price` — **проекция** покрывающей версии (sync); прямые UPDATE
  запрещены (PATCH-роут → `set_product_price`).
- Медиа: файлы — Storage-бакеты (0026: avatars/covers/portfolio/product_images
  + media); метаданные — `product_media`; union в чтении сокращается до одной
  таблицы + бакета.
- **Вывод из эксплуатации:** `product_images` (мёртвое зеркало),
  `cake_builder_options` (мёртв), `reviews` (пустое зеркало), `wholesale_prices`
  (без писателей), ревизия `product_videos`/`product_slices`/`product_variants`.

## 3. Personal Moments (переговоры → сохранённая позиция)

**Владельцы фактов:** `inquiries` (запрос праздника) · `negotiations`
(предложение: quoted_price — КОПЕЙКИ) · `negotiation_revisions`
(история котировок; `change_reason='accepted'` — снимок согласования).

- Связь с заказом: `negotiations.order_id` (0004) — единственная живая связь;
  «позиция израсходована заказом» = order_id NOT NULL.
- Снимки в заказе: `orders.metadata.offerBinding` + `metadata.personal_moment`
  (0099) — immutable.
- `order_negotiations` — таблица-двойник, **не используется** → вывод.
- Правило: после accept цена читается только из accepted-revision (см. 02 §2).

## 4. Orders

**Владельцы фактов:** `orders` (шапка, статус производства, адрес/дата,
снапшоты тарифа) · `order_items` (ценовой снимок позиций) ·
`order_status_history` (БД-аудит переходов) · `domain_events` (таймлайн).

- `orders.payment_status` — **производное представление** платежа: пишет
  ТОЛЬКО транзитор платежа (webhook / direct-payment / cancel-refund через
  RPC). Значение `failed` отсутствует в enum — битый writer `orders/route.ts:619`
  удалить.
- `orders.status` — один транзитор: движок `lib/ops/lifecycle.ts`; PATCH/
  courier/admin вызывают его же (матрица в PATCH дублирует движок — унификация).
- Снапшоты: `tariff_snapshot`, `commission_rate_snapshot`, `legal_status_snapshot`,
  `metadata.acceptance_snapshot` — immutable, пишутся в момент checkout.
- `deliveries`, `order_tracking`, `courier_locations` — домен доставки с FK на
  orders; статус доставки — владелец `deliveries`, заказ — потребитель.

## 5. Payments & Ledger

**Владельцы фактов:** `payments` (операционная строка платформенного платежа)
· `financial_ledger` (ЕДИНСТВЕННЫЙ финансовый факт, append-only, idempotency) ·
`refunds` + `yookassa_refund_events` (0039 — дедуп возвратов) ·
`direct_payments` (маршрут Б, деньги мимо платформы).

Правила:
- `payments.refund_amount`/статус refunded — только RPC `apply_yookassa_refund`;
  reserve/reset-пути (0035, `payment/refund:428-480`) — свести к одному RPC.
- «Оплата состоялась» = `financial_ledger(payment_succeeded)`; `orders.payment_status`
  и карточка UI — проекции.
- `escrow_accounts` — призрак без серверного писателя (только триггер 0011) →
  вывод; эскроу-факт = payment_status='escrow' + ledger.
- `split_payments`, `gift_certificates` — ревизия актуальности.

## 6. Payouts

**Владельцы фактов:** `payout_requests` (заявка, с резервом) · `payouts`
(исполненная выплата) · `confectioner_transactions` (журнал финопераций
кондитера, RLS 0039).

- Создание заявки — один путь: `payouts/request` (deduct+reserve атомарно);
  legacy `admin/payouts:206` (без списания) — вывести или переиспользовать RPC.
- `confectioners.balance`/`totalEarnings` — **проекция**: пишутся только
  транзакционным RPC (`release_escrow_order` 0037 / deduct 0094 / add), с
  периодической сверкой Σ(ledger)↔balance.

## 7. Production & Capacity

`order_production` · `order_production_checklist` · `capacity_reservations` ·
`ops_tasks`. Владельцы фактов производства; заказ — потребитель (события в
domain_events: production_started/completed и т.п.). Структуру сохранить.

## 8. Inventory & Supply

`inventory_items` · `inventory_movements` (RPC атомарные: apply_inventory_movement_atomic,
apply_order_write_off_atomic 0081) · `inventory_write_offs` ·
`supplier_products` · `supplier_product_movements` · `purchase_orders(+items,
status_history)` — закупочный контур.

Правило: склад ≠ закупка; связь через movement-документы, не прямой дубль сумм.

## 9. Comms

`chat_channels` · `chat_messages` (+ `chat_message_reads`, reactions, members)
· `negotiation_messages` (сообщения переговоров) · `notifications` (dedup 0060)
· `support_tickets` + `ticket_messages`.

**Вывод/ревизия:** `chat_rooms` (дублёр каналов), `message_reactions` vs
`chat_message_reactions` (пары), `message_attachments` (ревизия), медиа чатов →
единый механизм attachment.

## 10. Content / CMS

`cms_pages` + `cms_versions` + `cms_page_history` + `cms_audit` · `cms_blocks`/
`cms_sections`/`cms_section_blocks` · `cms_banners` · `cms_nav_menu` vs
`nav_menu_items` (дублёр — ревизия) · `cms_site_settings`/`site_settings`/
`configs` (три конфиг-таблицы — унифицировать) · `cms_media`/`media_files`/
`uploads` (ревизия: один медиа-домен).

## 11. Recipes

`recipes` · `recipe_versions` · `recipe_ingredients(+substitutes)` ·
`recipe_steps` · `recipe_media` · `recipe_marketplace` (витрина+роялти) ·
`recipe_purchases` (entitlement, UNIQUE(recipe,buyer)) ·
`recipe_production_*` (карты/батчи) · `recipe_card_cost_history`.
Структура зрелая — сохранить; карта домена фиксируется как есть.

## 12. Marketing & Loyalty

`promo_codes` + `promo_code_usages` (+ RPC increment/decrement — атомарный
used_count) · `promo_campaigns` · `promotions` · `loyalty_transactions`
(EARN/DEDUCT, дедуп) · `loyalty_partners`/`loyalty_cross_actions`/
`loyalty_point_exchanges` · `referrals` · `gift_certificates` (ревизия).
Владельцы фактов названы; ничего объединять не требуется.

## 13. Automation / Ops-платформа

`scheduled_jobs` · `semaphores` · `domain_events` (единый журнал) ·
`fraud_alerts`/`fraud_log` (пары — ревизия) · `app_error_events`/
`app_incidents`(+history) · `audit_log` vs `audit_logs` (дублёры → объединить) ·
`maintenance_log` vs `maintenance_logs` (дублёры) ·
`financial_audit_log` vs `financial_audit_logs` (дублёры).

## 14. Вне реляционной модели

Storage-бакеты (0026): `avatars`, `covers`, `portfolio`, `product_images`,
`documents`, `media` (CMS). Правило: бакет хранит файл; метаданные о нём —
в доменной таблице (product_media / profiles.avatar_url / confectioners.portfolioImages).

## 15. Сводные решения по структуре

| Решение | Объекты | Обоснование |
|---|---|---|
| **Оставить отдельными, связать FK/событиями** | payments ↔ direct_payments (разные маршруты денег); supplier_products ↔ inventory_items (закупка ≠ склад); профили-роли ↔ profiles | Разные факты и жизненные циклы; объединение размыло бы владельцев |
| **Объединить** | product_media ∪ (products.images из ai-photo) ; reviews → product_reviews; пары дублёров логов (audit_log/audit_logs, maintenance_*, financial_audit_*); cms_nav_menu/nav_menu_items; chat_rooms → chat_channels | Один и тот же факт, две таблицы |
| **Вывести из эксплуатации** | escrow_accounts, order_negotiations, product_images, cake_builder_options, reviews, wholesale_prices, ~85 неиспользуемых таблиц (полный список — Inventory-режим generated/db-inventory.json: таблицы без ссылок в app-access-registry) | Нет ни одного писателя/читателя в приложении |
| **Переопределить роль** | products.price, confectioners.balance, orders.payment_status → проекции; financial_ledger → единственный фин-журнал; domain_events → единственный таймлайн | Конкуренция писателей зафиксирована аудитом |

## 16. Ключевые инварианты целевой модели

1. FK-граф: orders ← order_items/payments/direct_payments/refunds/
   order_status_history/order_production/deliveries; negotiations.order_id → orders
   (единственный обратный указатель Personal Moments, условные UPDATE).
2. Уникальности-стражи фактов: `UNIQUE(user_id, metadata->>idempotency_key)`
   (0060), `UNIQUE(dedup_key) WHERE NOT NULL` (0060), `yookassa_refund_events PK`
   (0039), `UNIQUE(recipe_id,buyer_id)` (0072), `UNIQUE(inquiry_id, confectioner_id)`
   (0004).
3. Деньги: рубли (инфра), копейки — только negotiations.* и граница провайдера;
   CHECK >0 на новых записях (0034).
4. Каждый статус — один транзитор + CAS; каждое движение денег — append-only
   с idempotency-ключом; каждый таймлайн-факт — domain_events с dedup-ключом
   `<fact>:<provider>:<op-id>`.
