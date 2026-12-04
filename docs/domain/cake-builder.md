# Конструктор тортов (Cake Builder): структура, код и план консолидации

- **Версия**: 1.0 (2026-12-02)
- **Основа**: ревизия фактического кода `src/` (страница 1669 строк, диалог 1063, формула 334, хук истории 61, легаси-хук 697, миграции 0004/0014/0020/0063, API `/api/builder/*`, `/api/inquiries`, `/api/cart`, `/api/checkout`)
- **Связанные документы**: `docs/domain/roles-cabinets-additions.md` (v2.0, факт A-9 о двойном рендере), `docs/domain/dashboards-audit.md`

---

## 0. Резюме для руководителя

Конструктор — мастер из 9 шагов с двумя выходами: (1) **RFQ** — запрос цены у выбранных кондитеров с переговорами; (2) **корзина** — покупка сразу по оценке с обязательным серверным пересчётом цены. Формула цены **уже единая** для клиента и сервера (`src/lib/cake-builder-pricing.ts`) — это образцовая часть кода. Главные проблемы лежат не в формуле, а в **двойном UI** (страница + диалог с расходящимися фиксами) и в **расхождении контрактов отправки**: рабочим путём в реальный пайплайн `inquiries/negotiations` обладает **диалог**, а страница фактически отправляет через legacy `/api/quotes`. Итог — план консолидации §15 (4 фазы, ~5–8 часов работы).

---

## 1. Назначение и бизнес-сценарии

| Сценарий | Путь | Результат |
|---|---|---|
| **RFQ «Запросить цену»** | Мастер → шаг 8 (выбор до N кондитеров) → отправка | `cake_builder_drafts` → `inquiries` → `negotiations` → переговоры → заказ |
| **«Добавить в корзину»** | Шаг ≥ 7 → кнопка в футере | custom-позиция корзины (`productId=""`) → checkout пересчитывает цену сам |
| **Витрины рядом** | Партнёры/магазины декора | `/api/builder/partners`, `/api/builder/decor-shops` (public GET) |

Ключевой принцип безопасности расчётов: **клиентская цена — только оценка**. Сервер (`/api/cart`, `/api/checkout`) валидирует конфиг и пересчитывает цену по той же формуле; расхождение «корзина↔checkout» исключено (fail-closed при недоступности справочника начинок).

---

## 2. Карта файлов

| Слой | Файл | Строк | Роль |
|---|---|---|---|
| Роут | `src/app/cake-builder/page.tsx` | 5 | `<RouteFallback view="cake-builder" />` |
| **UI-страница** | `src/components/cake-builder/cake-builder-page.tsx` | 1669 | Мастер, 2 колонки, success-screen, 2 модалки |
| UI-диалог (легаси) | `src/components/cake-builder/cake-builder-dialog.tsx` | 1063 | Модальная версия, монтируется всегда в `route-fallback.tsx:222` |
| Состояние | `src/lib/store.ts` (слайс `cakeBuilder`, 163–169, 589–592, 904–944, 1262–1301) | — | Конфиг + undo/redo (лимит 50) + `addCustomToCart` |
| История | `src/lib/use-cake-builder-history.ts` | 61 | Ctrl+Z / Ctrl+Y, активны пока конструктор на экране |
| **Формула (единая)** | `src/lib/cake-builder-pricing.ts` | 334 | Цена + валидация + человекочитаемое описание |
| Серверные начинки | `src/lib/builder-fillings-server.ts` | 22 | БД→mock слияние, fail-closed (throw → 503) |
| Отправка RFQ (страница) | `src/lib/use-inquiry-submit.ts` | 124 | **Мёртвый контракт** — см. находку CB-1 |
| Отправка RFQ (диалог) | внутри `cake-builder-dialog.tsx:162–232` | — | **Рабочий контракт** `project` + рубли |
| Легаси-хук | `src/lib/supabase/use-cake-builder.ts` | 697 | **Сирота**: используется только собственным тестом |
| Визуал | `cake-visual-map.ts` (184), `cake-visual-preview.tsx` (290), `cake-slice-visualizer.tsx` | — | Маппер + SVG; `CakeVisualPreview` **не подключён**; живёт `FillingSlicePreview` |
| Справочники | `src/lib/mock-data.ts:1812–2222` | — | `CAKE_BUILDER_OPTIONS` (статический фундамент) |
| API | `src/app/api/builder/{config,partners,decor-shops}/route.ts`, `/api/inquiries`, `/api/fillings/*`, `/api/quotes` | — | См. §11 |
| БД | `supabase/migrations/0004_cake_builder_chat.sql`, `0014_builder_config.sql`, `0020_filling_moderation.sql`, `0063_cake_project_spec.sql` | — | См. §12 |

---

## 3. Точки входа и рендер

- **Страница** `/cake-builder`: `page.tsx` → `RouteFallback case 'cake-builder'` (SPA-навигация с `/` и прямой URL). Открывается из шапки (`navigate("cake-builder")`).
- **Диалог**: `<CakeBuilderDialog />` смонтирован **безусловно** в `RouteFallback` (строка 222), показывается при `store.cakeBuilderOpen`. Открывается двумя CTA на главной (`home-page.tsx:290, 760` → `setCakeBuilderOpen(true)`).
- **Оба UI делят один `store.cakeBuilder`** — начатый в диалоге проект продолжается на странице (и наоборот) до явного reset.

---

## 4. Состояние и undo/redo

```ts
// src/lib/types.ts:1324
export interface CakeBuilderState {
  step: number;                    // 0..8 (отображается 2.5 как подшаг)
  productType?, eventType?, base?, tiers?, shape?,
  filling?, coating?,
  decorations: string[]; dietary: string[];
  city?, deliveryDate?, deliveryType?: "delivery"|"pickup", address?,
  servings?, quantity?, inscription?, comment?
}
```

- `updateCakeBuilder(patch)` — пушит снапшот в `cakeBuilderPast` (`CAKE_BUILDER_HISTORY_LIMIT = 50`), **обрывает redo-ветку**; `undoCakeBuilder/redoCakeBuilder` — past/present/future.
- `useCakeBuilderHistory(active)` — глобальный keydown; игнорирует `INPUT/TEXTAREA/SELECT/contentEditable`; страница активирует всегда (`active=true`), диалог — только при открытости.
- `addCustomToCart({config, quantity=1, agreedPriceRub})` — дедуп по `JSON.stringify(config)`: та же конфигурация → `+quantity`; `agreedPriceRub` (цена принятого предложения) — **только для отображения**, в checkout не уходит.

---

## 5. Справочники опций — три источника

### 5.1 Статический фундамент `CAKE_BUILDER_OPTIONS` (mock-data.ts:1812)

- **22 productTypes**: у каждого `unit` («порция»/«шт»), `priceBase` (торт 1500 ₽ … леденцы 80 ₽), `default/min/max` servings/quantity, **`steps[]`** (какие шаги мастера доступны), **`applicableBases[]`** (фильтр основ; `[]` = основа не нужна), `hasTiers/hasShape`.
- **8 shapes** (круг +0 … своя форма +800 ₽), **4 tiers** (+0…+6000 ₽, диапазоны гостей и рекомендуемый вес), **20 eventTypes**, **6 bases** (+0…+400 ₽), **8 mock-начинок**, **6 coatings** (+0…+500 ₽), **8 decorations** (+150…+800 ₽), **6 dietary** (без цены).

### 5.2 Динамические начинки из БД (`fillings`, миграция 0020)

- UI: `GET /api/fillings/list?status=APPROVED&limit=200`; не-админ видит только APPROVED (+свои PENDING).
- Маппинг цены: `price = Math.round((price_multiplier − 1) × 1000)` (1.0→0, 1.3→+300 ₽).
- Обогащение UI: `flavor_group` (8 групп вкуса с иконками), `color_code` (свотч и срез), `is_seasonal`/`season_months` (бейдж «сезон»).
- **Fallback UI**: пустой ответ → 8 mock-начинок. **Fallback сервера запрещён**: `loadBuilderFillingsForValidation()` бросает при ошибке БД → 503 (защита от расхождения корзина↔checkout).

### 5.3 Редактируемые справочники (миграция 0014)

`builder_config` (8 категорий, CRUD ADMIN через `/api/builder/config`), `builder_partner_offers`, `builder_decor_shops` — витрины партнёров и магазинов декора. Примечание: `builder_config` пока **не подключён** к мастеру как источник опций — мастер читает mock + `fillings` (задел на будущее).

---

## 6. Мастер из 9 шагов

Раскладка страницы: слева шаги, справа sticky-«Ваш заказ» (состав, `FillingSlicePreview` среза, оценка = региональная цена + доставка, пометка «Финальную цену предложат кондитеры»).

| Шаг | Контент | `canProceed()` (страница) |
|---|---|---|
| 0 | Тип изделия (22 карточки). Выбор **сбрасывает** base/filling/coating, ставит default-порции/количество, авто-переход дальше | productType |
| 1 | Мероприятие (20) | eventType |
| 2 | Основа — фильтр по `applicableBases`; пустой список → «основа не требуется» | base |
| 2.5 | Ярусы (только `hasTiers`, рекомендация по гостям) + форма (`hasShape`). **В цену не входят** — это ТЗ для RFQ | — |
| 3 | Начинка: БД+mock, фильтр по группам вкуса, свотчи `color_code`, «сезон», ℹ️-карточка со срезом | filling |
| 4 | Покрытие (6) | coating |
| 5 | Декор (multi) | true |
| 6 | Диета (multi) | true |
| 7 | Город, дата (**Popover-календарь** — реальный DOM вместо нативного popup, фикс «ухода» из конструктора), delivery/pickup, адрес, порции | city+date+type |
| 8 | Кондитеры (фильтр по городу), «Дополнительные условия» (надпись ≤50, комментарий, скидка 0–30% слайдером) | ≥1 кондитер |

Модалки: `OptionDetailModal` (детальная карточка с доплатой) и `AdditionalConditionsModal` (надпись/комментарий/скидка).

### 6.1 Расхождения «страница ↔ диалог» (важно для консолидации)

| Аспект | Страница | Диалог |
|---|---|---|
| Шаг 7, адрес при delivery | **не обязателен на клиенте** (отклонит только сервер) | **обязателен** (`canProceed`: `pickup || address.trim()`) — совпадает с zod-требованием API |
| Фильтр кондитеров | cityMatch / deliveryCities / **всегда пропускает «Москва»** | cityMatch / deliveryCities; **+ отсев демо-записей** (regex UUID на `userId`); Москвa-fallback отсутствует |
| Выбор кондитера | `conf.id` (потом резолв в userId через `GET /api/confectioners`) | **сразу `conf.userId`** |
| Лимит кондитеров | 5 (toast) | **без клиентского лимита** (API допускает 20) |
| Отправка | `useSubmitInquiry` → **мёртвый контракт** (CB-1) | `POST /api/inquiries` с `{project, estimatedPriceRubles…}` — рабочий |
| Защита от двойного сабмита | нет | `isSubmitting` guard |
| Успех | toast + список «Кому отправлено» | toast + success-экран |
| Close | reset немедленно | reset через 300 мс (плавно) |

---

## 7. Формула цены — единый модуль (образец кода)

```ts
// src/lib/cake-builder-pricing.ts
unit   = productType.priceBase + base.priceBase + filling.price
         + coating.price + Σ decorations.price
«порция»: price = unit + max(0, servings − minServings) × 180   // BUILDER_EXTRA_SERVINGS_RATE
«шт»:     price = unit × quantity
// затем calculateRegionalPriceSync(price, city)
```

- **tiers/shape в формулу не входят** (осознанно: это подсказки RFQ, цена — за кондитером).
- `calculateBuilderUnitPrice` (без региона) / `calculateBuilderPrice` (с регионом); `null` при неизвестном productType.
- `validateBuilderConfig` (сервер): неизвестные id основы/покрытия/начинки/декора/диеты → **отказ** (не молчаливое игнорирование); quantity/servings — целые 1..999; декор ≤20; надпись ≤100; комментарий ≤1000; цена проверяется **до и после** региона (region-clamp может замаскировать отрицательную базу).
- `describeBuilderConfig` → «Торт на заказ: бисквит, начинка: малиновый конфитюр, свежие ягоды, 12 порций» (заголовок корзины и `order_items.product_title`); `builderConfigParams` → пары для чекаута.
- Источник начинок на сервере: `loadBuilderFillingsForValidation()` = БД (`status='APPROVED' AND is_active`) → слияние с mock (`mergeBuilderFillings`: mock первым, DB дополняет).

---

## 8. RFQ-поток: контракты и фактические пути

### 8.1 Рабочий контракт `/api/inquiries` (POST) — путь диалога

```json
{ "project": { "productType": "cake", "eventType": …, "base": …, "tiers": …,
    "shape": …, "filling": …, "coating": …, "decorations": [], "dietary": [],
    "servings": 12, "quantity": 1, "city": "…", "deliveryDate": "YYYY-MM-DD",
    "deliveryType": "delivery", "address": "…", "inscription": "", "comment": "" },
  "confectionerIds": ["<auth users UUID>"],
  "estimatedPriceRubles": 4200, "estimatedDeliveryCostRubles": 300,
  "requestDiscount": true, "discountPercent": 10, "discountComment": "…" }
```

Сервер (zod + транзакция `withClaims`):
1. Валидация: дата ISO, адрес обязателен при delivery, 1–20 кондитеров без дубликатов, цена ≤ 10 млн ₽, скидка ≤ 30%.
2. Проверка кондитеров **fail-closed**: каждый id должен быть auth-UUID с активной ролью CONFECTIONER и `verified + verificationStatus='approved'`; запрет «самому себе».
3. Атомарно: INSERT `cake_builder_drafts` (`is_submitted=TRUE`, `project_spec` JSONB с ценами в рублях и копейках) → INSERT `inquiries` (`status='open'`, `expires_at +48ч`, `negotiations_count`) → INSERT `negotiations[]` (`pending_confectioner`) → системное сообщение в каждую переговорку.
4. Событие `inquiry.created` в n8n (нефатально при сбое).

### 8.2 Находка CB-1 (P1): у страницы первичный путь мёртв

`use-inquiry-submit.ts` шлёт `{ draftId, confectionerIds, estimatedPrice (КОПЕЙКИ) }` — **этот контракт роутом больше не принимается**: zod `submitSchema` требует `project` + `estimatedPriceRubles`, ветки под `draftId` в `route.ts` нет. Хронология контракта в комментариях хука устарела.

Фактическое поведение страницы на проде:
1. `supabaseBrowser.insert(draft)` — успешен при живой сессии;
2. `POST /api/inquiries` → **400** (zod) → mutation бросает;
3. страница молча уходит в **legacy `POST /api/quotes`** (таблица `quote_requests`) → параллельный контур, вкладка «Заявки из конструктора» кондитера остаётся пустой;
4. при недоступности quotes — локальные negotiations в store (демо-режим).

**Вывод**: единственный UI, чья отправка попадает в реальный пайплайн переговоров, — **диалог** (инвертированная ситуация: легаси-оболочка живее основной страницы). Исправление — фаза 0 плана консолидации.

### 8.3 Полный каскад страницы (после починки останутся 2 уровня)

`/api/inquiries` (рабочий контракт) → fallback `/api/quotes` → fallback store. Каскад оправдан как деградация, но после стабилизации уровень quotes стоит пометить как deprecated.

---

## 9. Корзина → checkout (golden path ТЗ P1)

- `addCustomToCart`: оценка через `calculateBuilderPrice` (для UI), позиция `productId: ""`, `custom.config` — снимок, `title = describeBuilderConfig`, картинка `/builder-bg.png`; дедуп по снимку; переход на checkout с учётом пути (`window.location.assign("/checkout")` вне `/` — фикс ZV33-8d).
- `/api/cart` и `/api/checkout`: `loadBuilderFillingsForValidation` → `validateBuilderConfig` (422 при невалидном) → `calculateBuilderPrice` → запись в order с `product_title` из описания. Клиентская цена **не** отправляется и не доверяется.

---

## 10. Переговоры (машина статусов)

```
pending_confectioner → quoted → accepted | declined | counter_offered | expired
```

- Квотирование кондитера: снапшот прошлого предложения в `negotiation_revisions` (append-only, `change_reason: initial|price_adjustment|counter_offer|discount_offered`) → update `quoted_*` → системное сообщение.
- Принятие покупателем: negotiation → `accepted`; inquiry → `converted` (+`closed_at`); **остальные переговорки inquiry авто-declined**; `negotiations.order_id` → заказ.
- Realtime: `useNegotiationMessages` — подписка `postgres_changes` INSERT/UPDATE по `negotiation_messages` → invalidate TanStack Query.
- Кабинеты: покупатель — вкладка «Предложения кондитеров» (`buyer-offers`); кондитер — «Заявки из конструктора» (`GET /api/inquiries?filter=available`, city-фильтр; RLS через EXISTS по negotiations).

---

## 11. API-роуты

| Роут | Методы / доступ | Таблица |
|---|---|---|
| `/api/builder/config` | GET public (группировка по category, `?active=false` для всех), POST/PUT/DELETE ADMIN/SUPER_ADMIN | `builder_config` |
| `/api/builder/partners` | GET public (city/productType/partnerType, лимит ≤200), POST AUTHENTICATED, PUT/DELETE владелец/ADMIN | `builder_partner_offers` |
| `/api/builder/decor-shops` | GET public (city, category `contains`, rating desc), CRUD ADMIN | `builder_decor_shops` |
| `/api/fillings/list` | GET, не-админ: только APPROVED (+свои PENDING), лимит ≤500 | `fillings` |
| `/api/fillings/create \| moderate \| [id] \| [id]/slice \| ai-generate-slice` | управление начинками (кондитер/админ) | `fillings` |
| `/api/inquiries` | GET (own / available), POST атомарный (см. §8.1) | drafts+inquiries+negotiations |
| `/api/quotes` | legacy RFQ (fallback) | `quote_requests` |

---

## 12. Схема БД

**0004_cake_builder_chat.sql** (все с RLS):
- `cake_builder_options` — UNIQUE(category,key), `price_modifier` копейки, metadata JSONB. (Используется легаси-хуком-сиротой; актуальный мастер читает mock+fillings.)
- `cake_builder_drafts` — user_id FK, снапшот шагов, step, is_submitted; **0063 добавил** `product_type, tiers, shape, quantity, address, project_spec JSONB`.
- `inquiries` — снапшот + `estimated_price`/`estimated_delivery_cost` (копейки) + `status open|closed|expired|converted` + `expires_at +48ч` + `negotiations_count` + `project_spec`.
- `negotiations` — **UNIQUE(inquiry_id, confectioner_id)**, quoted_price/delivery_cost/prep_time/items(JSONB), discount_*, `order_id` FK orders.
- `negotiation_revisions` — append-only история цены, `changed_by`, `change_reason`.
- `negotiation_messages` — text, attachments JSONB, `is_system`, read_at (realtime).

**0014**: `builder_config`, `builder_partner_offers`, `builder_decor_shops`. **0020**: модерация `fillings` (status PENDING/APPROVED/REJECTED, flavor_group, color_code, price_multiplier, сезонность, usage_count).

---

## 13. Визуализация

- `FillingSlicePreview` (`cake-slice-visualizer.tsx`) — подключён и на странице, и в диалоге: SVG-срез торта по названию начинки (в ℹ️-карточке и в «Ваш заказ»).
- `cake-visual-map.ts` — чистый изоморфный маппер `CakeBuilderConfig → CakeVisual` (форма/цвета тела-начинки-покрытия/подтёки/глифы декора/надпись ≤40/ярусы 1-2). Палитры согласованы с фирменной гаммой (бордо `#8b2635`). Юнит-тесты есть.
- **`CakeVisualPreview` — сирота**: компонент определён и протестирован через маппер, но не смонтирован ни на странице, ни в диалоге. Кандидат на подключение в правую колонку (фаза 3).

---

## 14. Тесты

`cake-builder-pricing.test.ts` (формула/валидация), `cake-builder-options.test.ts` (справочник), `cake-builder-history.test.ts` (undo/redo), `builder-fillings-server.test.ts` (слияние), `cake-visual-map.test.ts` (маппинг), `supabase-hooks.test.ts` (легаси-хук), `checkout/fillings-failclosed.test.ts` (503 при недоступности каталога), `cart/route.test.ts` (custom-позиции).

---

## 15. Находки и технический долг

| ID | Серьёзность | Находка |
|---|---|---|
| **CB-1** | **P1 → ЗАКРЫТО (2026-12-03)** | Единый клиент `cake-builder-submit.ts`, диалог удалён, отправка страницы на рабочем контракте `{project, estimatedPriceRubles}` → `/api/inquiries`. |
| CB-2 | P2 | Двойной UI (1669 + 1063 строк) с расходящимися фиксами: валидация адреса, фильтр демо-кондитеров, лимит 5/∞, защита от двойного сабмита, календарь — чинились по отдельности. Тот же класс долга, что A-9 (v1/v2-кабинеты). |
| CB-3 | P3 → ЗАКРЫТО (2026-12-04) | Сирота-хук `use-cake-builder.ts` удалена вместе с блоком exports-теста (supabase-hooks.test.ts); блок теста заменён на CI-проверку отсутствия модуля. |
| CB-4 | P3 → ЗАКРЫТО (2026-12-04) | `CakeVisualPreview` смонтирован в правую колонку мастера («Ваш заказ»), мемоизированный конфиг из store; маппер без изменений. |
| CB-5 | P3 | `builder_config` (админ-CRUD готов) не подключён как источник опций мастера — справочники захардкожены в mock. |
| CB-6 | P4 → ЗАКРЫТО (2026-12-03) | canProceed(7) = серверному правилу (адрес при delivery), guard двойной отправки в едином клиенте. |
| CB-7 | P4 → ЗАКРЫТО (2026-12-04, e2e) | Скидка входит в payload единого клиента (`discountPercent/discountComment`, submit.ts:137–138) и в negotiations (`discount_requested/percent/comment`, route.ts:245–252) — подтверждено чтением кода после CB-1. |

---

## 16. План консолидации «диалог → страница»

**Цель**: один мастер, один контракт отправки, один набор правил валидации; диалог убрать. Формулу цены, БД и Realtime не трогаем.

### Фаза 0 — починка отправки + инвентаризация (~1 ч)
1. **CB-1**: перевести отправку страницы на рабочий контракт — вынести сборку тела из `cake-builder-dialog.tsx:184–210` в общий модуль. Удалить из страницы цепочку `useSubmitInquiry` (или переписать хук на контракт `{project, rubles}` без клиентского draft-вставки).
2. Решить судьбу сирот: `use-cake-builder.ts` — удалить (тест переносится/удаляется вместе с хуком); `CakeVisualPreview` — оставить до фазы 3.
3. Зафиксировать diff-таблицу §6.1 как чек-лист унификации.

### Фаза 1 — единая логика (~2–3 ч)
1. `src/lib/cake-builder-submit.ts` (или хук `useCakeBuilderSubmit`): сборка `{project, confectionerIds(userIds), estimatedPriceRubles, delivery, discount}`, `isSubmitting`, обработка 400/422 с человекочитаемыми полями zod. Один клиент для обоих UI (до фазы 2 — только для страницы).
2. Общий `canProceed(step, state)`: адрес обязателен при delivery (как в диалоге = как требует API), лимит 5 кондитеров, отсев демо-кондитеров по UUID `userId`, выбор сразу по `userId` (убрать резолв `GET /api/confectioners` — он больше не нужен при прямом `userId`).
3. Юнит-тесты на новый модуль сабмита (мок fetch: 201 / 400 / 422).

### Фаза 2 — один UI (~1–2 ч)
1. Два CTA главной (`home-page.tsx:290, 760`) → `navigate("cake-builder")` вместо `setCakeBuilderOpen(true)` (состояние в store общее — пользователь продолжит с того же шага; при желании — toast «Продолжаем ваш проект»).
2. Удалить `<CakeBuilderDialog />` из `route-fallback.tsx:222` и файл `cake-builder-dialog.tsx` (−1063 строки). Проверить, что `cakeBuilderOpen`/`setCakeBuilderOpen` больше нигде не читаются (очистить store-поля либо оставить как deprecated no-op на один релиз).
3. Убедиться в работе обоих путей рендера (факт A-9): SPA-переход с `/` и прямой URL `/cake-builder`.

### Фаза 3 — полировка (~1–2 ч)
1. Подключить `CakeVisualPreview` в правую колонку страницы (под «Ваш заказ») — данные уже в store, маппер протестирован.
2. Deprecated-метка на `/api/quotes` + задача на вывод из эксплуатации (после наблюдения пару недель).
3. Ручной e2e-чеклист: RFQ с 1 и 5 кондитерами (проверка вкладки кондитера «Заявки из конструктора»), скидка 10%, delivery без адреса (кнопка заблокирована), pickup, undo/redo на шагах 2–5, календарь, добавление в корзину и серверный пересчёт на checkout, повторная отправка той же конфигурации (дедуп корзины).

### Риски и меры
| Риск | Мера |
|---|---|
| Скрытые пользователи диалога (CTA главной) | CTA переводятся на ту же страницу — поведение сохраняется, состояние общее |
| Ужесточение валидации (адрес) «сломает» часть сценариев | Это требование API и так: клиент наконец совпадает с сервером; ошибка сервера теперь не 400, а понятная блокировка кнопки |
| A-9: двойной путь рендера | Тестировать SPA-навигацию и прямой URL после каждой фазы |
| Регресс RFQ | Фаза 0 решает P1 отдельно и независимо — её можно выкатить до консолидации |

### Критерии приёмки
- `grep setCakeBuilderOpen(true)` → 0 вхождений; `CakeBuilderDialog` отсутствует; файл диалога удалён.
- Заявка со страницы фиксируется в `inquiries`/`negotiations` (не в `quote_requests`) — **подтверждено e2e 2026-12-04** (см. §17 v1.2).
- Одна реализация сабмита/валидации; тесты зелёные; ручной e2e-чеклист пройден в обоих путях рендера.

**Оценка**: 5–8 часов суммарно; фаза 0 — самостоятельный hotfix (можно выкатить сразу).

---

## 17. История версий

- **1.2 (2026-12-04)** — ручной e2e RFQ-пайплайна замкнут в обе стороны (покупатель → БД → кабинет кондитера); находка и фикс: seed_vitrine.sql без ролей CONFECTIONER (c1–c4 — fail-closed 422 при отправке; роли добавлены в seed, идемпотентно); находка и фикс: шаг 7 не наследовал город шапки (userCity → cakeBuilder.city в useEffect на входе в шаг; TDZ-регресс при переносе пойман и исправлен в той же сессии); CB-7 закрыт по факту кода. Демо-накопитель: локальный seed (SEED_MODE=demo + seed_vitrine) теперь позволяет полный e2e RFQ.
- **1.1 (2026-12-04)** — фаза 3 завершена: CB-3 (сирота-хук удалена, −697 строк), CB-4 (превью подключено), /api/quotes помечен @deprecated; плюс чистка сирот v1-вкладок (ателье/уроки/НПД-налоги/каналы/extra-tabs ×2, −~3900 строк) в рамках A-9.
- **1.0 (2026-12-02)** — первое полное описание по коду; находки CB-1…CB-7; план консолидации.
