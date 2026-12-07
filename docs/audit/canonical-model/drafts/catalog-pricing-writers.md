# Каталог и цены — реестр писателей (draft, Task 3-b)

Проект: CONDITERA (/home/z/my-project). Метод: grep + точечные чтения src и supabase/migrations.
Критерий: на каждый бизнес-факт — один владелец; остальное — снимки/проекции/журналы.
Все пути относительно `src/` (если не указано иное); миграции — `supabase/migrations/`.

---

## Факт 1: Цена товара (products.price / product_price_history)

- **Владелец (кандидат):** `product_price_history` (0083:17-38) — версионный владелец «эффективной цены на момент t»; `products.price` (0002:50) — денормализованная проекция «текущей» цены, синхронизируемая функциями. `get_product_price_at` (0083:137-177) — единственный резолвер; legacy-фолбэк (version_id NULL) синтезирует строку из products.price.
- **Писатели `products.price`:**
  - `app/api/products/route.ts:619-641` — INSERT admin-ветки (price:623) + `seedInitialPriceHistory` (:652-657, хелпер :840-870 → `set_product_price(source='system', reason='initial')` :850) — и столбец, и версия согласованно.
  - `app/api/products/route.ts:762-788` — INSERT legacy-ветка кондитера (price:772) + seed :799-804.
  - `app/api/products/[id]/route.ts:263` (mapCardFieldsToSnake price) → `:399-404` **PATCH обновляет products.price НАПРЯМУЮ, без строки истории** (owner или admin).
  - `app/api/confectioner/products/[id]/price/route.ts:208` — `set_product_price` (UI кондитера; функция сама синкает products.price, 0083:316-319).
  - `app/api/admin/price-history/correct/route.ts:182-196` — `set_product_price(source='admin_correction')` + аудит :204-218 (только активная покрывающая версия; исторические immutable :151-174).
  - `public.sync_effective_product_prices()` (0083:351-389, UPDATE products :374-380) — ленивый catch-up, вызывается из `products/route.ts:155` (GET каталога), `checkout/route.ts:386`, `orders/route.ts:340` через `syncEffectiveProductPricesSafe` (`lib/price-version.ts:28-37`, never-throw).
- **Читатели:** `resolveCurrentPriceSafe` (`lib/price-version.ts:46-79`, null на legacy-фолбэке) → checkout:410, orders:367, products/[id]:222 (`priceEffectiveFrom`), `b2b/orders/route.ts:250` (фолбэк), `confectioner/products/[id]/price-at`.
- **Снимки/проекции:** `product_price_audit` (0083:54-66) — append-only журнал.
- **Конфликт/риск (главный):** PATCH `/api/products/[id]` пишет `products.price` мимо истории → расхождение «products.price vs покрывающая версия»; первый же catch-up **молча перезапишет** ручную правку значением истории (или наоборот — заказ возьмёт products.price, если резолв вернул null). Т.е. PATCH-путь — второй «владелец», нарушающий единственность. Комментарий 0002:50 «price в копейках» устарел: 0083:4 и 0034 фиксируют РУБЛИ (int).

## Факт 2: order_items.unit_price + price_version_id (0084)

- **Владелец (кандидат):** сама строка order_items — серверный снимок цены на момент создания заказа. `price_version_id` (0084:11-16) — ссылка на версию истории (NULL = legacy/custom/wholesale).
- **Писатели:**
  - `app/api/checkout/route.ts:407-414` (резолв версии), `:443` (+ price_modifier начинки), `:484-492` (product-позиция, price_version_id), `:511-519` (custom конструктора, price_version_id NULL), `:535-537` (оверрайд quoted_price), INSERT `:848-855`.
  - `app/api/orders/route.ts:365-371` (резолв), `:376-384` (строка), INSERT `:575-588` (legacy-путь, та же привязка).
  - `app/api/b2b/orders/route.ts:225-259` — wholesale из `wholesale_prices` → price_version_id **NULL** (другой прайс-лист, комментарий :239-243), фолбэк на розничную версию :247-253; INSERT :311-314.
  - `lib/personal-moments.ts:448-461` — восстановление order_items из снимка metadata.personal_moment (админ-reconcile) — **без price_version_id**.
- **Снимок или живая цена?** Снимок: unit_price не обновляется ни одним код-путем после INSERT; сервер не доверяет клиентской цене (CheckoutSchema цен не содержит).
- **Конфликт/риск:** комментарий 0002:232 «unit_price в копейках» противоречит фактическим рублям (identity 0034). Восстановленные строки без price_version_id ломают полную трассируемость (осознанно: версия неизвестна).

## Факт 3: metadata.pricing в orders (PR-2C)

- **Владелец:** `orders.metadata.pricing` — аудит-снимок привязки цен, пишется ОДИН раз при INSERT.
- **Писатели:** `app/api/checkout/route.ts:723-732` (pricingMeta: resolvedAt, currency='RUB', items[{productId, priceVersionId, unitPrice}], deliverySource='server'), INSERT metadata `:787-814` (ключ pricing :792). Ни один код-путь не обновляет orders.metadata (комментарий :811-813).
- **Снимки/проекции:** миграция 0099:29+ бэкфиллит `metadata.personal_moment` из `offerBinding` (единственный SQL-писатель метаданных). Серверная доставка: клиентский deliveryCost сохраняется только в аудит (`orders/route.ts:394-405`).
- **Конфликт/риск:** нет; jsonb-ключ аддитивный, но дублирует order_items.price_version_id (журнал vs нормализованная колонка — приемлемо).

## Факт 4: Согласованные цены Personal Moments (negotiations.quoted_price, копейки)

- **Владелец (кандидат):** `negotiations.quoted_price` (0004:115, КОПЕЙКИ) + неизменяемый снимок `negotiation_revisions` (0004:144-164) с `change_reason='accepted'`.
- **Писатели quoted_price:**
  - `app/api/negotiations/[id]/route.ts:146-158` — PATCH action='quote' (кондитер/admin; гвард «accepted нельзя переписать» :120-125 → 409). Ревизии: 'initial'/'price_adjustment' :129-139.
  - accept (`:224-244`) цену НЕ меняет — пишет revision-снимок `change_reason='accepted'` (:224-234, якорь binding).
- **Писатели negotiations.order_id (расходование предложения):** checkout `:872-877` (условный update `is order_id null` — первый выигрывает), cancel `app/api/orders/[id]/cancel/route.ts:141-146` (release → null), webhook `app/api/payment/webhook/route.ts:702-711` и `:820-827` (release при отмене/полном возврате), reconcile `lib/personal-moments.ts:354-360` (условное восстановление), SQL 0098:17-21 (release по отменённым заказам).
- **Читатели/binding:** checkout `:259-306` (`validateNegotiationBinding`, `lib/negotiation-binding.ts:101-167` — 403/409/410, OFFER_ALREADY_ORDERED :146-157), `applyNegotiationPriceBinding` (`negotiation-binding.ts:193-228` — оверрайд единственной custom-позиции, копейки→рубли :48-50), `metadata.offerBinding` (`:241-262`, пишется checkout:795), `metadata.personal_moment` (`lib/personal-moments.ts:65-95`, checkout:799-810).
- **Может ли quoted_price измениться ПОСЛЕ accept?** В src — нет: единственный писатель (quote) закрыт гвардом 409 (:120-125); accept/decline/counter цену не трогают; триггер 0085 — бэкстоп expiry, не цены. **Остаточный риск:** binding читает LIVE `negotiations.quoted_price` (checkout:261), а не значение из 'accepted'-ревизии (ревизия даёт только revisionId-якорь checkout:541-548) — любой прямой SQL/будущий код, меняющий quoted_price у accepted-переговорки, попадёт в следующий checkout; детекция — сверка в reconcile (`personal-moments.ts:325-331` флаг mismatch).

## Факт 5: Тарифы кондитера (tariff_snapshot / commission_rate_snapshot / legal_status_snapshot)

- **Владелец (кандидат):** `confectioners.tariff` (легаси camelCase-схема 0017) + кодовая таблица ставок `lib/confectioner-tariff.ts:17-25` (TARIFF_RATES: START .15, PROFI .1, PREMIUM .05, BASIC .15, BUSINESS .08; DEFAULT .15). Комиссии как колонки БД нет — ставка ВЫЧИСЛЯЕТСЯ из кода.
- **Писатели confectioners.tariff:** только onboarding `app/api/confectioner/onboarding/route.ts:365` (дефолт 'START'). API смены тарифа НЕ найдено (UI ведёт на /dashboard?tab=tariff — бэкенд-ручки нет; admin approve тариф не пишет).
- **Писатели снапшотов в orders:** `loadConfectionerOrderSnapshot` (`lib/confectioner-tariff.ts:37-64`: поиск по `userId` + verificationStatus='approved', иначе null-снапшоты) → `checkout/route.ts:784-786`, `orders/route.ts:428-431` (INSERT :523-525).
- **Читатели:** `app/api/payouts/request/route.ts:96,303`, `app/api/cron/escrow-release/route.ts:201` — payout-math считает комиссию от снапшота.
- **Конфликт/риск:** живой источник тарифа почти «заморожен» (нет ручки изменения); null-снапшот → молчаливый дефолт 0.15 в payout-math (документировано в шапке confectioner-tariff.ts:5-12); ставки в коде vs тариф в БД могут разойтись при добавлении тарифа.

## Факт 6: Категории и варианты (начинки/опции конструктора)

- **Владелец категорий:** `product_categories` (0002:21-36, 28 категорий-сид). Писателей в src НЕТ (только seed миграции). Читатели: `app/api/catalog/categories/route.ts:63`, products-маршруты; products.category_id FK + легаси-резолв по slug `products/route.ts:592-601, 741-753`.
- **Владелец начинок:** `fillings` (0010:8-26; модерация-колонки 0020:19-55).
  - Писатели: `app/api/fillings/create/route.ts:71-83` (INSERT status='PENDING'), `app/api/fillings/moderate/route.ts:52-60` (approve → APPROVED / reject → REJECTED, admin).
  - ЕДИНЫЙ справочник cart↔checkout: `lib/builder-fillings-server.ts:11-22` (DB APPROVED+is_active, fail-closed throw → 503), вызывается из `checkout/route.ts:373` и `/api/cart`; `mergeBuilderFillings` (`lib/cake-builder-pricing.ts:96-105`) — mock-каталог базой, DB-строки перекрывают по id (mock остаётся легаси-фолбэком, НЕ отдельным источником для денег).
- **cake_builder_options** (0004:22-38): писателей в src НЕТ (RLS admin-write, сид) — мёртв в live-коде (0083:9 фиксирует аналогично для product_variants 0006:27).
- **builder_config** (0014:7+) — живая админ-CRUD таблица опций: `app/api/builder/config/route.ts:99-105` (POST), `:136-149` (PATCH), `:174` (DELETE). Плюс `builder_decor_shops`/`builder_partner_offers` (0014:37,74) — `app/api/builder/decor-shops/route.ts:73,129`, `app/api/builder/partners/route.ts:81`.
- **coatings/decorations** (0010): деньгами в checkout НЕ являются — информационные атрибуты (`checkout/route.ts:447-470`).
- **Конфликт/риск:** ТРИ системы опций конструктора (cake_builder_options — мёртв, builder_config — админ-CRUD, mock в cake-builder-pricing + fillings — деньги). Начинки — единственный денежный модификатор (checkout:443); coatings/decorations молча бесплатны.

## Факт 7: Медиа товара (product_media / product_images / products.images)

- **Владелец (кандидат):** `product_media` (0052:22+) — файлы+статусы модерации; products.images и product_images — легаси-проекции, склеиваемые при чтении.
- **Писатели product_media:** `app/api/products/[id]/media/route.ts:297-311` (INSERT status='pending', файл в pending/); PATCH `media/[mediaId]/route.ts:128-130` (approve → 'approved', файл в published/), `:162-163` (возврат в pending), `:188-190` (reject), is_cover `:239-244, :344`, reorder `media/reorder/route.ts:107-110`; DELETE `media/[mediaId]/route.ts` (в транзакции). Очередь модерации: `app/api/admin/product-media/route.ts:100-110` (GET).
- **product_images** (0002:90-100): писателей в src НЕТ — read-only легаси-зеркало (Prisma-порождение); читают `products/route.ts:281`, `products/[id]/route.ts:161`, `wishlist/route.ts:69`, `use-marketplace.ts:203`.
- **products.images text[]** (0040:120): единственный API-писатель — `app/api/products/ai-photo/route.ts:100-106` (attach AI-фото); POST/PATCH products изображения из body НЕ пишут (images идут только в автоМодерацию `products/route.ts:664,811`).
- **Storage bucket product_images** (0026:21+, owner-write RLS) vs общий upload-шим bucket 'media' (`lib/upload-service.ts:9-10,137-145`).
- **Склейка при чтении:** `products/[id]/route.ts:122-170` — approved product_media (∪ products.images ∪ product_images, dedupe, media-URL первыми).
- **Конфликт/риск:** три места правды о картинках; продукт-карточка собирается union'ом — порядок/обложка зависят от трёх источников; bucket product_images объявлен, но реальный upload идёт через shim 'media'.

## Факт 8: Отзывы

- **Владелец:** `product_reviews` (0002:119-142, UNIQUE(product_id,user_id); order_id — 0057:13-17).
- **Писатели:** `app/api/reviews/route.ts:272-284` — INSERT от покупателя по завершённому заказу, **status='approved' сразу** (конвейера auto-approve нет, комментарий :265-268; ручная модерация теоретически доступна, но PATCH-ручки на отзывы в src не найдено).
- **Двойник:** таблица `reviews` (0017:74-84, camelCase Prisma-зеркало) — читается только модераторской очередью (`moderator/queue/route.ts:116`) и CRM (`crm/customers/[id]/route.ts:123`); писателей НЕТ → мусорный дубль.
- **Проекции:** products.rating_average / reviews_count (0002:62-63) — агрегаты (пересчёт в этом пункте не трассирован).
- **Конфликт/риск:** «reviews» и «product_reviews» — таблицы-двойники; витрина пишет в product_reviews, а админ-очередь смотрит в пустое зеркало reviews.

## Факт 9: Сохранённые позиции (корзина / избранное / negotiations)

- **cart_items** (0002:159-176; custom-позиции 0062:15-17, product_id nullable; `client_ref` 0062a:25-30, UNIQUE(user_id, client_ref)):
  - Писатели: `app/api/cart/route.ts:304,350` (INSERT), `:311` (upsert по client_ref), DELETE :396; `app/api/cart/[ref]/route.ts:58,95` (PATCH/DELETE c проверкой владения (user, client_ref)); очистка после заказа `checkout/route.ts:1064`; чистка зомби `lib/cleanup.ts:285`; read-only cron abandoned-cart:54.
- **product_favorites** (0002:145-151): писатели `app/api/wishlist/route.ts:156-160` (INSERT), `:146-149` и `:188-194` (DELETE), toggle идемпотентен 23505 (:164-168). Отдельно `favorite_confectioners` (0006:91).
- **negotiations как «сохранённая позиция с ценой»:** custom-торт живёт как inquiry→negotiation с quoted_price; граница: binding расходуется ОДНИМ заказом (`order_id` guard, `negotiation-binding.ts:146-157`; release при отмене — факт 4).
- **Конфликт/риск:** границы чистые; клиентская корзина — лишь ссылка (client_ref), цены при checkout всегда пересчитываются сервером (факт 2) — сохранённая цена корзины не источник.

## Факт 10: RPC search_products

- **Определение:** 0003:6-44 — `search_products(search_query, result_limit)` RETURNS SETOF products; FTS по search_vector + trigram по title; только `status='published' AND deleted_at IS NULL`; SECURITY DEFINER, grant anon/authenticated.
- **Единственный вызывающий:** `lib/supabase/use-marketplace.ts:300-306` (useSearchProducts, клиентский rpc).
- **Конфликт/риск:** серверный `/api/search` (`app/api/search/route.ts:4`) использует Meilisearch (`lib/meilisearch.ts`, reindex `/api/search/reindex`) — ДВА поисковых движка над одним каталогом; RPC не знает про цены-версии (возвращает строки products как есть).

## Факт 11: Отдельные «каталоги» (дубликаты/соседние витрины)

- `products` (0002:41-77) — розничный каталог кондитеров (владелец основного money-path).
- `service_products` (0029) — услуги (writers: `app/api/services/route.ts:240-266` INSERT, `[id]/route.ts:123-126` PATCH, в т.ч. price/old_price).
- `supplier_products` (0019:420) — B2B-каталог поставщиков: writers `app/api/supplier/warehouse/route.ts:95-110` (INSERT черновик), `:225-227` (пополнение quantity, транзакция); витрина-читатель `app/api/b2b/catalog/route.ts:68-77` (GET). «b2b_catalog» как таблицы нет.
- `inventory_items` — параллельная сущность закупок: `app/api/supplier/products/route.ts:183-197` пишет ИМЕННО её (не supplier_products) — два «склада поставщика» с разными API.
- `decor_products` (0040:103) — витрина декора; читатель `app/api/decor/products/route.ts:54` (GET), писателей в src не найдено (сид/внешняя загрузка).
- `recipes` + `recipe_marketplace` (0012:64) + `recipe_purchases` (0012:97) — магазин рецептов: writers `app/api/recipes/marketplace/route.ts:333-335` (base_price/premium_price).
- `wholesale_prices` (0017:1030) — оптовый прайс: читает только `b2b/orders/route.ts:227`, писателей в src нет (сид) — мёртвый прайс-лист при живом B2B-пути.
- Легаси-зеркала Prisma (0017, camelCase): `reviews`, `video_reviews` и др. — read-only или пустые.
- `product_attributes` (0002:106, price_modifier «в копейках») — не используется checkout (модификаторы только через fillings).
- `builder_decor_shops` / `builder_partner_offers` (0014) — справочники конструктора (см. факт 6).

---

## Сводка главных конфликтов источников истины

1. **products.price двоевластие:** PATCH `/api/products/[id]` (products/[id]/route.ts:399-404) пишет цену мимо product_price_history; catch-up sync_effective_product_prices (0083:374-380) потом молча перезаписывает.
2. **negotiations.quoted_price:** гварды не дают переписать после accept в src, но checkout берёт живое значение, а не 'accepted'-снимок (checkout/route.ts:261 vs :541-548).
3. **Комиссия в коде:** ставки только в confectioner-tariff.ts:17-25, в БД колонки нет; null-снапшот → дефолт 0.15.
4. **Медиа в трёх местах:** product_media (живой) + product_images (мёртвое зеркало, writers нет) + products.images (пишет только ai-photo) — склейка union'ом при чтении.
5. **Дубликаты:** reviews vs product_reviews; inventory_items vs supplier_products; три системы опций конструктора; два поисковых движка (Meilisearch vs search_products RPC); wholesale_prices без писателей.
6. **Устаревшие комментарии схем:** 0002:50 и 0002:232 говорят «копейки», код и 0034/0083 — рубли.
