# Аудит сценариев через дашборды: действия и реалистичность управления по ролям

**Версия:** 1.0 (2026-12-02)
**Метод:** полная трассировка «таб → источник данных → действия → серверный роут» по всем 26
дашборд-компонентам (~150 табов) и ~350 API-роутам. Три потока: CUSTOMER/CONFECTIONER (v1+v2),
SUPPLIER/COURIER/ADMIN/MODERATOR/SUPPORT/RECIPE_DEVELOPER/LOYALTY_PARTNER/VENUE_OWNER, extra-хаб 20 ролей.
**Главный вопрос:** «исправлять или пересматривать весь код?» → ответ в §1.

---

## 1. Вердикт: пересмотр не нужен, нужна волна точечных патчей

**Архитектура здорова.** Единственная карта роль→кабинет (`primary-role.ts`, exhaustiveness-guard на tsc),
сильный серверный ролевой гейтинг (все `/api/admin/*` — ADMIN/SUPER_ADMIN через `requireAnyRole`;
supplier/courier/moderator/operator/loyalty/marketplace — свои guards), реальные REST-роуты почти под каждый
домен, единый слой хелперов (`_shared.tsx`, `http-helpers`).

**Деградация — не системная, а слоистая.** Проблемы концентрируются в трёх классах, каждый лечится патчем:

| Класс | Масштаб | Лечение |
|---|---|---|
| Мёртвые/бьющие в пустоту кнопки (нет onClick, `toast.success` без сервера) | ~25 кнопок в 12 файлах | проводка к существующим API или честный `disabled` |
| MOCK-табы (zustand-моки, фейковые цифры, `Math.random`) | ~60 табов из ~150 | подключение СУЩЕСТВУЮЩИХ роутов (они уже написаны!) |
| Структурные развилки | 3 шт. | локальные решения (см. §4) |

Полный «пересмотр всего кода» **не требуется**. Реально работающий контур: заказы (полный жизненный цикл),
подписки, закупки, склад, производство (карты/партии), рецепты (+маркетплейс), модерация, CRM, чаты,
курьерские доставки, CMS, 2FA, лояльность cross-actions — всё на реальных API с ролевыми guards.

---

## 2. Матрица по кабинетам (после патчей волны «А» от 2026-12-02)

Статусы: OK = реальные данные + рабочие действия; MOCK = мок-данные; PARTIAL = смешанно;
NO-HANDLER* = мёртвые кнопки честно задизейблены патчем.

### CUSTOMER
| Кабинет | Табы | Вердикт |
|---|---|---|
| v1 (`customer-dashboard.tsx`, `/dashboard`) | 16 | 10 OK (заказы с отменой/повтором/возвратом/отзывом/чатом, подписки, покупки рецептов, избранное, уведомления, брони, настройки+2FA); «Организация»/«Адреса» — честные заглушки (A-19); «Праздники/Рефералка/Трекинг» — MOCK-стор |
| v2 (`customer-dashboard-v2.tsx`, SPA) | 9 | заказы read-only (PARTIAL), избранное с реальным удалением (A-11), настройки реальные (A-10); бейдж «0» снят |

### CONFECTIONER
| Кабинет | Табы | Вердикт |
|---|---|---|
| v1 | 37 | 19 OK (today, заказы, чат, товары+цены, рецепты, принятые рецепты, срезы (A-fix1), инвентарь, закупки, производство, аналитика, ателье, уроки, симплекс, геймификация, AI-фото, предсказания, настройки+2FA); 14 MOCK (tax, channel, tasting, reviews, clients, marketing, printing, delivery, team, calendar, gantt, reminders, payment, promotions); финансы PARTIAL (баланс из мок-профиля кондитера) |
| v2 | 9 | today/overview/orders/products/production/recipes/earnings OK; inquiries — полный рабочий таб с формой оффера (A-12); настройки реальные (A-10) |

### SUPPLIER — 9 табов OK (A-fix2: удалены 2 таба с гарантированным 403); finance «Ожидают оплаты — » (плейсхолдер)
### COURIER — обзор/активные/история/настройки OK; «За всё время» теперь реальная сумма по доставкам (A-15); профиль — без выдуманного «Автомобиль»
### ADMIN — 34 таба: 21 OK; 12 MOCK (orders, moderation/reviews ×2, blacklist, audit, tasting ×3, venues, events, printing, seo); automation PARTIAL (демо помечено)
### MODERATOR — 7/7 OK. SUPPORT/OPERATOR — OK (эскалации, чат, assign/resolve)
### RECIPE_DEVELOPER — 4/5 OK (subscriptions — честный STUB; settings — A-18)
### LOYALTY_PARTNER — 3/5 OK; профиль/API-ключ — честно задизейблены (A-16)
### VENUE_OWNER — listings/bookings OK; venue/services/priceLists/overview/earnings MOCK; кнопки A-17
### Extra-хаб (20 ролей) — MODERATOR, SUPPORT, RECIPE_DEVELOPER полностью реальные; VENUE_OWNER/FOOD_SERVICE/ANIMATOR_AGENCY/RECREATION_CENTER/KIDS_CLUB — 1-2 реальных таба (listings, bookings); COPYWRITER/BLOGGER/PICKUP_POINT/WHOLESALER/TASTER/FRANCHISEE/NUTRITIONIST/CORPORATE_CLIENT/QUALITY_INSPECTOR/CERTIFICATION_AGENT/EVENT_ORGANIZER — overview-MOCK + EmptyState; INSPECTOR (v2) — 7/7 MOCK с мёртвыми кнопками (волна 2)

---

## 3. Патчи, применённые 2026-12-02 (волна «А»)

| ID | Файл | Что исправлено |
|---|---|---|
| A-fix1 | confectioner-slice-editor-tab.tsx | **BROKEN-ENDPOINT**: GET `/api/fillings?status=APPROVED` (роута нет) → `/api/fillings/list?status=APPROVED`; mock-фолбэк удалён → честная ошибка с «Повторить». Раньше PUT бил по фейковым id мока |
| A-fix2 | supplier-dashboard.tsx | Табы «Anti-fraud» и «Кондитеры» удалены — рендерили ADMIN-only компоненты → 403 и пустые экраны. 9 табов, все рабочие |
| A-10 | customer-dashboard-v2, confectioner-dashboard-v2 | Dead-end `navigate("settings" as never)` (вью не существует → вечный skeleton) → ProfileSettings + TfaSettings прямо в табе |
| A-11 | customer-dashboard-v2 | Кнопка-сердце без onClick → реальное удаление через DELETE /api/wishlist + refetch |
| A-12 | confectioner-dashboard-v2 | Read-only список запросов с мёртвой «Ответить» → полный ConfectionerInquiriesTab (реальная форма оффера, PATCH /api/negotiations/[id]) |
| A-13 | extra-dashboards.tsx | Fallback `roles[0]` (возрождение D-01) → `pickPrimaryRole` |
| A-14 | extra-dashboards.tsx | AI_ASSISTANT вёл в экран ошибки → информационный экран (служебная роль) |
| A-15 | courier-dashboard.tsx | «За всё время» = month×6 (выдумка) → сумма по факту доставок; «Автомобиль»/«Активен» → честное «—» |
| A-16 | loyalty-partner-dashboard.tsx | Мёртвые «Сохранить» и «Сгенерировать API ключ» → disabled+пометка; фейковый ключ «••••» → «Ключ не выдан» |
| A-17 | venue-owner-dashboard.tsx | «Создать площадку» и 2 «Сохранить» без onClick → disabled+пометка |
| A-18 | recipe-developer-dashboard.tsx | Мёртвое «Сохранить» профиля автора → disabled+пометка |
| A-19 | customer-dashboard.tsx | «Редактировать реквизиты» и «Стать юрлицом» (менял тип ТОЛЬКО в store — ложный успех) → disabled+пометка; мок-адрес «ул. Тверская» → честная карточка с переходом в настройки (реальный CRUD адресов там) |
| A-20 | profile-settings.tsx | Мёртвая кнопка 2FA (toast.info) → полноценный TfaSettings встроен во ВСЕ кабинеты, где есть настройки |
| A-21 | tfa-settings.tsx | Статус 2FA-заглушка `useState(false)` → реальный GET /api/profile → two_factor_enabled, бейдж «Проверяем статус...» при загрузке |
| A-fix3 | types/city.ts + city-selector-content.tsx | MajorCitiesResponse → PaginatedResponse&lt;CityWithCount&gt; (роут реально возвращает confectionersCount) — снят старый TS-ошибки |
| A-fix4 | api/auth/forgot-password/route.ts | Лишнее свойство `template` в sendTemplateEmail (TS2353) — убрано |

**Проверка после волны А:** `bun run lint` — 0 ошибок; `tsc --noEmit` — 0 ошибок (было 4).
Dev-сервер :3000 — `/`, `/dashboard`, `/api/fillings/list` — 200.

---

## 4. Структурные развилки (решения, а не патчи)

1. **Двойной рендер v1/v2 (A-9)** — главная развилка. v1 (`/dashboard`) — полный кабинет;
   v2 (SPA-fallback) — облегчённое зеркало на PostgREST. Пользователь получает РАЗНЫЕ кабинеты
   в зависимости от точки входа. Решение: миграция вкладок v1→v2 (или унификация точки входа) — волна 2.
   До тех пор правило: **любая новая функция подключается в оба пути** (как сделано с подписками и принятыми рецептами).
   **СТАТУС 2026-12-05: диспетчеризация сведена (заключительный этап A-9).** Все три точки входа
   (SPA `/`, stub-маршруты, прямой URL `/dashboard`) рендерят кабинеты через единый
   `DashboardRenderer` (src/components/dashboard/dashboard-renderer.tsx) — один набор dynamic-чанков,
   одна диспетчеризация view→компонент, один skeleton. Попутно закрыты два расхождения копий:
   в dashboard/page.tsx отсутствовал кейс dashboard-venue-owner (вечный skeleton на прямом URL)
   и нишевые dashboard-view падали в skeleton вместо ExtraDashboards. Сироты v1-вкладок вычищены
   ранее (v1.1, −~3900 строк). Остаток волны 2 — проводка данных вкладок v2 (§5), точка входа более
   не развилка: оба пути рендерят одни и те же v2-компоненты.
2. **~60 MOCK-табов** — «пересматривать» не нужно: под большинство домены API уже существуют
   (`/api/channel/*`, `/api/promotions`, `/api/taster/*`, `/api/franchisee/*`, `/api/nutritionist/*`,
   `/api/pickup-point/*`, `/api/certification/*`, `/api/copywriter/*`, `/api/b2b/*`, `/api/inspector/*`,
   `/api/reviews`, `/api/team/*`, `/api/blacklist`-домен, ledger для финансов). Нужна проводка,
   не переписывание. Порядок — по бизнес-ценности: финансы кондитера → админ-orders/moderation →
   extra-хаб (18 ролей получат рабочие кабинеты дёшево).
3. **Тихие ошибки `if (res.ok)` без else** (4+ компонента: moderator, email, fraud-monitor,
   confectioner-verification) — при 401/403/500 пользователь видит «пусто». Заменить на ErrorState
   через handleRouteError-паттерн — механическая волна патчей.

## 5. Осталось (волны 2-3, приоритет)

- **Волна 2 (данные)**: проводка существующих API вместо моков (см. §4.2); ErrorState вместо тихих ошибок;
  финансы кондитера на ledger (блокер OI-fin-3 — роялти 0.05/85%); admin orders/moderation на реальные таблицы.
- **Волна 2 (структура)**: миграция вкладок v1→v2; применить миграцию 0092 (recipe_acceptances) в dev/прод;
  VerificationStatusBanner во все v2.
- **Волна 3 (чистка)**: dead code — admin-antifraud-tab.tsx, admin-extra-tabs.tsx,
  confectioner-payment-tax-tab.tsx, negotiation-tabs.tsx, confectioner-portfolio-tab.tsx,
  DashboardFallback (route-fallback:227), легаси-кейс dashboard-venue-owner (app/page.tsx:262),
  мёртвая ветка listings в EventOrganizerDashboard (extra-dashboards:409).
- **Знать и терпеть до волны 2**: лояльность exchanges без фильтра по партнёру (RLS прикрывает);
  `rating: 0 // TODO` в use-dashboards.ts:382 (v2 показывает «Рейтинг 0»); calendar-таб v1 читает store-заказы
  вместо useRealOrders.

## 6. История версий

- **1.1 (2026-12-05)** — A-9 закрыта на уровне диспетчеризации: создан единый DashboardRenderer,
  три копии dynamic-импортов/switch/skeleton сведены (app/page.tsx, route-fallback.tsx,
  dashboard/page.tsx); фиксы: dashboard-venue-owner на прямом URL, нишевые роли → ExtraDashboards.
- **1.0 (2026-12-02)** — первичный полный аудит: 26 кабинетов, ~150 табов, ~350 роутов; вердикт
  «патчи, не пересмотр»; волна «А» — 16 патчей (A-fix1..4, A-10..A-21); lint+tsc чистые.
