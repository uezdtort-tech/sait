# 02. Каталог и ценообразование — каноническая модель

> Раздел-приоритет (указание владельца). Разделяем три понятия: **бизнес-факт** /
> **финансовый факт** / **производное представление** — на примере цены.
> Доказательства: `drafts/catalog-pricing-writers.md`, `generated/db-inventory.md`.

## 1. Цена — эталонное разделение трёх понятий

| Понятие | Утверждение | Владелец | Механика |
|---|---|---|---|
| **Бизнес-факт** | «Кондитер назначил цену X на товар P, действует с момента Y» | `product_price_history` (0083) — append-only версии | Пишется ЕДИНСТВЕННОЙ RPC `set_product_price` (0083:182-346, синк `products.price` :317-319); вызовы: кондитер `confectioner/products/[id]/price/route.ts:208`, админ-коррекция `admin/price-history/correct/route.ts:182-196`, первичный seed при создании товара `products/route.ts:652,799` |
| **Финансовый факт** | «В заказе N позиция куплена по цене Z, версия цены V» | `order_items.unit_price` + `order_items.price_version_id` (0084) — серверный снимок в момент checkout | checkout `:407-414,484-492,848-855`; legacy `/api/orders:365-384,575-588`; аудит-копия `orders.metadata.pricing` (checkout `:723-732,792`); wholesale `b2b/orders:239-259` (version NULL — легаси-маркер) |
| **Производное представление** | «Текущая цена товара в витрине» | `products.price` = **проекция** покрывающей версии | Пересчитывается: `sync_effective_product_prices()` (0083:351-389, вызовы `products/route.ts:155`, `checkout:386`, `orders:340`) и чтение через `resolveCurrentPriceSafe` (lib/price-version.ts) с фолбэком |

**Двоевластие цены (главный конфликт каталога):** PATCH `/api/products/[id]`
обновляет `products.price` напрямую, минуя историю — `products/[id]/route.ts:263,399-404`.
При следующем catch-up-синке projection-значение молча перезаписывается
покрывающей версией → витрина «мигает» между введённой вручную ценой и
историей. **Целевое правило:** `products.price` не пишет никто, кроме
`set_product_price`/синка; PATCH-роут переводится на RPC (бизнес-факт = новая
версия в истории), ручная правка цены = новая версия, а не UPDATE.

## 2. Согласованные цены Personal Moments — цепочка снимков

Последовательность фиксаций (каждая immutable после своего шага):

1. **Котировка:** `negotiations.quoted_price` (КОПЕЙКИ, 0004) — пишет только
   quote-экшн `negotiations/[id]/route.ts:146-158`; после accept — гвард 409
   (`:120-125`) запрещает перезапись через API.
2. **Снимок принятия:** `negotiation_revisions` (`change_reason='accepted'`) —
   якорь согласования; берётся при binding (checkout `:541-548`).
3. **Снимок заказа:** `order_items.unit_price` (рубли, оверрайд custom-позиции
   через `applyNegotiationPriceBinding`, lib/negotiation-binding.ts) +
   `orders.metadata.offerBinding` (аудит) + `orders.metadata.personal_moment`
   (серверный снимок связки для сверки, 0099).

**Остаточный риск (draft 3-b §4):** binding берёт *живой* `negotiations.quoted_price`
(checkout `:261`), а не значения accepted-revision. Прямая SQL-правка quoted_price
после accept (в обход API) попала бы в новый checkout. Детекция уже есть
(reconcile `personal-moments.ts:325-331` — snapshot_mismatch → needs_review);
**целевое решение:** binding сравнивает live-цену с accepted-revision и при
расхождении отказывается (409) — цена согласования читается ТОЛЬКО из снимка
принятия. Живая quoted_price остаётся бизнес-фактом переговоров, но не
источником для заказа.

## 3. Каталог — объекты и владельцы

| Объект | Владелец факта | Сегодня (писатели) | Дубли/ревизия |
|---|---|---|---|
| Товар | `products` | admin `products/[id]` (PATCH), кондитер `confectioner/products/**`, seed | `product_images` — МЁРТВОЕ зеркало (писателей нет); `product_videos`, `product_slices`, `product_variants` — ревизия целесообразности |
| Категории | `product_categories` + текстовые поля | — | Уточнить фактическое использование (categories как enum-строки в products) |
| Начинки/варианты | `fillings` (модерация, из活跃 конструктора) | `fillings/create`, `fillings/moderate` | ТРИ системы опций конструктора: `cake_builder_options` (мёртв), `builder_config` (админ-CRUD), `fillings`+mock (`builder-fillings-server.ts` — ЕДИНЫЙ справочник для денег). Оставить две: fillings (бизнес-справочник с ценами) + builder_config (структура UI); cake_builder_options вывести |
| Медиа товара | `product_media` (модерируемое) | upload `products/[id]/media/route.ts:297-311`, approve/reject `media/[mediaId]/route.ts:128-190`; storage-бакеты 0026 (product_images — публичный бакет) | Чтение — union трёх мест (`products/[id]/route.ts:122-170`); `products.images` пишет только ai-photo (`:100-106`). Целевое: `product_media` — единственная таблица; `products.images` — вывести из union; ai-photo пишет в product_media (source='ai') |
| Отзывы | `product_reviews` (writer `reviews/route.ts:272-284`, сразу approved) | — | `reviews` (0017) — пустое зеркало, читает только `moderator/queue:116` — вывести/объединить |
| Поиск | 2 системы: Meilisearch (`/api/search`) + RPC `search_products` (0003, caller `use-marketplace.ts:300`) | — | Определить одну; вторая — проекция/удаление |
| Сохранённые позиции | `cart_items` (client_ref = itemId Zustand) | cart routes, checkout (delete по client_ref, владелец user_id) | `product_favorites` / `favorite_confectioners` / `wishlist_items` — три списка; унифицировать семантику (тип объекта) |
| Оптовые цены | `wholesale_prices` | **писателей нет** | Вывести или реализовать |
| Отдельные «каталоги» | `recipe_marketplace`, `decor_products`, `service_products`, `b2b`-контур (`supplier_products` vs `inventory_items` двойной учёт) | каждый со своим контуром | Это РАЗНЫЕ факты (не объединять слепо), но зафиксировать границы: supplier_products (закупка) ≠ inventory_items (склад) — синхронизация через movement, не прямой дубль |

## 4. Единицы денег — конвенциональный конфликт

- `0002` комментарии («копейки») против фактических **рублей** во всём
  коде (`order_items.unit_price`, `payments.amount`, `orders.total`) и
  против 0034/0083 (identity денег: рубли). Фактическая конвенция:
  - `products`, `orders`, `payments`, `order_items`, `payouts`, `refunds` — **рубли**;
  - `negotiations.quoted_price`, `quoted_delivery_cost` — **копейки**
    (единственная точка конверсии `kopecksToRubles`, lib/negotiation-binding.ts);
  - провайдерские суммы (webhook, refunds RPC 0039) — копейки на границе,
    конверсия в рубли в точке применения.
- Целевое правило: комментарий-контракт на каждый money-столбец
  (0034 уже частично сделал); migrate-док-фикс комментариев 0002 не меняет
  данных — безопасно.

## 5. Целевые правила каталога/цен (резюме)

1. `product_price_history` — единственный владелец цены; `products.price` —
   проекция (sync) без прямых писателей.
2. Ценовые снимки заказа (`order_items`, `metadata.pricing`,
   `negotiation_revisions(accepted)`, `metadata.personal_moment`) — immutable;
   binding читает согласованную цену из снимка принятия.
3. `product_media` — единственная медиа-таблица товара; бакеты — хранилище
   файлов, не источник метаданных.
4. `product_reviews` — единственные отзывы; `reviews` выводится.
5. Начинки: `fillings` — бизнес-справочник с ценами; mock-данные — только
   тестовые, не попадают в деньги (проверено: checkout fail-closed на DB).
6. Каждый money-столбец — документированная единица (рубли/копейки) + CHECK
   (уже частично в 0034).
