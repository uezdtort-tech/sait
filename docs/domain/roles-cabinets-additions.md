# Дополнения к «Полное описание кабинетов, профилей, дашбордов и настроек» — статус внедрения

> Версия 2.0. Дата: 2026-12-01. Ревью канон-документа по ролям против фактического кода
> + трекинг внедрения. Основание: `src/lib/primary-role.ts` (30 ролей + GUEST/AI_ASSISTANT),
> prisma/schema.prisma (131 модель), supabase/migrations 0000–0092, n8n-workflows 01–26,
> financial-model.md v2.0.
>
> Обозначения статусов:
> - **В КОДЕ** — реализовано, подключено к рендеримому UI, данные из реальных таблиц.
> - **ЛЕГАСИ v1** — компонент существует, но подключён только в v1-кабинетах
>   (рендерятся при прямом заходе на `/dashboard`; SPA-навигация с `/` рендерит v2).
> - **ЧАСТИЧНО** — есть базовая версия, детализация из ревью отсутствует.
> - **КОМПОНЕНТ ЕСТЬ, НЕ ПОДКЛЮЧЁН** — файл существует, ни один рендер его не использует.
> - **ПЛАН** — только в этом документе, в коде отсутствует.

---

## 0. Внедрено 2026-12-01 (волна 1, P0)

| # | Что | Файлы | Статус |
|---|---|---|---|
| 1 | **«Мои подписки» CUSTOMER**: таб + компонент + API | `customer-dashboard-v2.tsx` (таб `subscriptions`), `customer-dashboard.tsx` v1 (SidebarTab «Подписки»), `customer-subscriptions-tab.tsx`, `/api/subscriptions` (GET с join products и именами кондитеров, **новый PATCH** pause/resume с ownership-проверкой и status-gating: отменённую/упавшую паузить нельзя) | В КОДЕ |
| 2 | **«Рецепты к производству» CONFECTIONER**: таб + компонент + API | `confectioner-dashboard-v2.tsx` (таб `recipes`), `confectioner-dashboard.tsx` v1 (SidebarTab «Принятые рецепты»), `confectioner-recipe-acceptances-tab.tsx`, `/api/confectioner/recipe-acceptances` (GET с join рецепта, **новый PATCH** pause/resume/remove, роль + ownership) | В КОДЕ |
| 3 | **Миграция 0092**: канонизация `recipe_acceptances` (A-8) | `supabase/migrations/0092_recipe_acceptances_canonical.sql`: старая таблица «отметок о приготовлении» → `recipe_cook_logs` (данные сохранены), создана каноническая (confectioner_id/price_from/prep_days/status, CHECK-констрейнты, RLS: владелец управляет своими, все читают active). После применения `/api/recipes/[id]/acceptances` начинает читать реальную таблицу вместо fallback на audit_logs | В КОДЕ (применение в dev/прод — у владельца) |
| 4 | DashboardShell-каркас (В-7, база) | `_shared.tsx`: DashboardShell (header+табы), DashboardSidebarLayout (sidebar-вариант, используется в v2), SidebarTab, SidebarStat, StatCard, EmptyState, LoadingState, ErrorState | В КОДЕ (было до ревью) |

Проверки волны 1: lint 0 ошибок, `tsc --noEmit` чисто, `/dashboard` рендерится, оба API
отвечают 401 без сессии. Ограничение песочницы: Supabase-ключи не заданы (auth-заглушка),
сквозной прогон с живыми строками — после применения 0092 и настройки env.

---

## А. Правки фактов (документ vs код) — статус

| # | В документе | В коде (канон) | Статус / что осталось |
|---|---|---|---|
| A-1 | STUDIO — отдельный кабинет | `dashboardViewByRole.STUDIO = "dashboard-confectioner"`: STUDIO рендерится в кабинет кондитера; масштаб задаёт `Confectioner.businessScale`, команда — `TeamMember` | ПЛАН: пометить раздел 3 канона как «целевое состояние» |
| A-2 | Не указан текущий статус кабинетов | Рендерятся 5 view напрямую (customer, confectioner, supplier, courier, admin) + **dashboard-extra** хаб покрывает 18+ ролей: BLOGGER, PICKUP_POINT, WHOLESALER, TASTER, FRANCHISEE, NUTRITIONIST, CORPORATE_CLIENT, QUALITY_INSPECTOR, CERTIFICATION_AGENT, COPYWRITER, MODERATOR, SUPPORT, ANIMATOR_AGENCY, RECREATION_CENTER, KIDS_CLUB, INSPECTOR, VENUE_OWNER, RECIPE_DEVELOPER (`extra-dashboards.tsx` roleMap) | ПЛАН: внести карту в канон (В-1) |
| A-3 | GUEST/AI_ASSISTANT «не имеют кабинета» | GUEST → fallback `dashboard-customer` (read-only); AI_ASSISTANT → dashboard-extra | ПЛАН: описать гостевой режим в каноне |
| A-4 | QUALITY_INSPECTOR и INSPECTOR слиты | Разные роли: INSPECTOR — финансовый аудит (`FinancialAuditLog`), QUALITY_INSPECTOR — производственные проверки | ПЛАН: развести полномочия в каноне |
| A-5 | Не отражена мульти-рольность | `pickPrimaryRole` по `ROLE_PRIORITY`; кабинет выбирается по приоритету | ПЛАН: раздел «Мульти-роли» (В-4); переключатель активной роли в header — не реализован |
| A-6 | «Реальные данные (никаких MOCK)» | Подтверждено; уточнение: mock только за feature-flag демо-режима | ПЛАН: формулировка в каноне |
| A-7 | Нет сервисных ролей | Сервисные контуры: n8n event bus (workflow 26), supabase functions (yookassa-webhook, abandoned-cart, bonus-expiry, tasting-reminder, daily-digest, send-push/email/notification, auto-close-tenders) | ПЛАН: раздел «Системные подписчики» (В-12) |
| A-8 | Таблица recipe_acceptances | Schema drift: миграция 0010 создала «отметки о приготовлении», Prisma-модель и API ждали «принятые к производству» — роуты молча fallback-или. Исправлено миграцией 0092 (rename в `recipe_cook_logs` + каноническая таблица + RLS) | В КОДЕ. Осталось: применить 0092 в dev/прод, перегенерировать `types.generated.ts` |
| A-9 | (добавлено при внедрении) Двойной путь рендера кабинетов | **ЗАКРЫТО (2026-12-03/04)**: /dashboard переведён на v2-чанки (v1 удалены, −3425 строк); SPA-переключатели (app/page.tsx и route-fallback.tsx) получили кейсы v2.0-ролей (recipe-developer, loyalty-partner, venue-owner) — все три точки входа рендерят одинаковый набор кабинетов по primary-role.dashboardViewByRole; dynamic()-импорты route-fallback вынесены на уровень модуля (устранён перемаунт кабинета на каждом рендере — «двойной рендер» из факта); мёртвый DashboardFallback (D-01-паттерн roles[0]) удалён; сироты-вкладки v1 (ателье/уроки/НПД-налоги/каналы/extra-tabs ×2) удалены — решение «не мигрируем»: 2FA и профиль уже в «Настройках» v2, ателье/уроки/налоги были мертвы с выпиливания v1 | — |
| A-10 | (добавлено 2026-12-02) Конструктор тортов: двойной UI + мёртвый контракт отправки | Полное описание и план консолидации — `docs/domain/cake-builder.md`. Главное: страница `/cake-builder` шлёт RFQ по устаревшему контракту (`draftId`+копейки), который `/api/inquiries` отклоняет (zod 400) → заявки уходят в legacy `quote_requests`, мимо вкладки кондитера «Заявки из конструктора»; рабочий контракт (`project`+рубли) реализован только в легаси-диалоге. Плюс сироты: хук `use-cake-builder.ts` (697) и превью `CakeVisualPreview` | ПЛАН (P1, CB-1): hotfix отправки страницы + консолидация диалог→страница (4 фазы, см. §16 cake-builder.md) |

---

## Б. Дополнения по ролям — статус

### CUSTOMER
- **Мои подписки на торты** (`cake_subscriptions`): таб, список с расписанием/скидкой 15%/следующей доставкой, пауза/возобновление/отмена, статы (прогноз трат в месяц, сэкономлено) — **В КОДЕ** (2026-12-01, см. §0.1).
- Мои рецепты (купленные, entitlement) — **В КОДЕ** (было: `myRecipes` в v1+v2, `MyPurchasedRecipes`).
- Брони площадок — **В КОДЕ** (было: таб `venues`, `VenueBookingsManager`).
- Праздники — **ЛЕГАСИ v1** (`CustomerHolidaysTab`); в v2 таба нет.
- Лояльность/уведомления — **ЛЕГАСИ v1** (`CustomerLoyaltyTab`, `CustomerNotificationsTab`); в v2 упрощённый таб «Бонусы».
- Реферальная программа — **ЛЕГАСИ v1** (`CustomerReferralTab`).
- Геймификация (бейджи/челленджи) — **ПЛАН**.
- Черновики конструктора + запрос цены (`constructor_drafts`, `price_inquiries`) — **ПЛАН** (запросы частично: таб `inquiries` в v2 читает `price_inquiries`).
- Видео-отзывы/лента — **ПЛАН**.
- Дегустации (tasting-reminder) — **ПЛАН**.
- SimpleX-канал — **ПЛАН** (контур есть у кондитера в v1).
- Подарочные сертификаты «полученные мной» + частичное погашение — **ПЛАН**.

### CONFECTIONER
- **Принятые чужие рецепты** (`recipe_acceptances`): таб «Рецепты к произв.» с ценовым диапазоном, prep_days, способами получения, пауза/снятие — **В КОДЕ** (2026-12-01, см. §0.2).
- Производство (карты и партии) — **В КОДЕ** (было: v1+v2 `ConfectionerProductionTab`).
- «Сегодня» (производственный центр) — **В КОДЕ** (было: v2 `ConfectionerTodayTab`).
- Масштаб бизнеса (home/business/enterprise) — **В КОДЕ** (было: v2 `ConfectionerScaleSettings`).
- Финансы: таб `earnings` в v2 (базовые суммы из useConfectionerDashboard), таб «Финансы»+«НПД и налоги» в v1 (inline, юрстатус, НПД-вычет), API выплат готов (`/api/payouts/request`: батч ≤50, 2FA) — **ЧАСТИЧНО**; детализация ревью (эскроу-статус по заказу, налоговые отчёты по режиму, взносы, бизнес-расходы) — **ПЛАН** (В-5).
- `ConfectionerPaymentTaxTab` — **КОМПОНЕНТ ЕСТЬ, НЕ ПОДКЛЮЧЁН** (v1 рендерит inline-версию налогов; компонент-сирота удалить или вмонтировать).
- Профиль ателье — **ЛЕГАСИ v1** (`ConfectionerAtelierTab`); в v2 нет.
- Уроки и мастер-классы — **ЛЕГАСИ v1** (`ConfectionerLessonsTab`).
- 2FA-настройки — **ЛЕГАСИ v1** (`TfaSettings`); в v2-настройках нет (важно для выплат).
- Закупки — **ЛЕГАСИ v1** (`ConfectionerProcurement`).
- Витрина рецептов (авторские) — **В КОДЕ** (v1 `RecipeAuthorManager`; v2 таба «Рецепты» (авторские) нет — только принятые).
- OI-fin-3 (роялти 0.05, 85% неаллоцированы) — **ОТКРЫТ**: до решения владельца платные рецепты не запускать.
- Live-стримы, акции/промокоды (в v1 есть `ConfectionerPromotionsManager`), подписчики (cake_subscriptions по кондитеру — UI нет), опт (`wholesale_prices` — UI нет) — **ПЛАН/ЧАСТИЧНО**.

### STUDIO (см. A-1)
- Команда/приглашения/задачи — **ПЛАН** в v2 (модели есть: `team_invitations`, `team_tasks`, `team_events`, `team_activity_log`).
- Верификация организации (`organization_verifications`) — **ПЛАН** в кабинете (админский таб верификации есть).

### SUPPLIER
- Кабинет — **В КОДЕ** (было: `SupplierDashboard`, каталог, склад, опт, закупки).
- RecurringOrder «подписочные контракты» — **ПЛАН**.
- Прогноз спроса (n8n 08) как источник рекомендаций — **ПЛАН**.

### COURIER
- Кабинет с трекингом — **В КОДЕ** (было: `CourierDashboard`).
- Финансовый раздел с пометкой «предварительно» (OI-fin-12) — **ПЛАН**.

### VENUE_OWNER
- Кабинет с CRUD услуг/прайсов + брони — **В КОДЕ** (было: `VenueOwnerDashboard` в extra-хабе, `VenueBookingsManager`).
- Комиссия площадки как финансовая линия R13 — **ПЛАН** (OI в financial-model).

### EVENT_ORGANIZER
- Тендеры — **В КОДЕ** (было: страница тендеров, авто-закрытие `auto-close-tenders`).
- Личный кабинет организатора — в extra-хабе — **ЧАСТИЧНО**.

### PICKUP_POINT
- Кабинет в extra-хабе — **ЧАСТИЧНО**; SLA хранения, комиссия за хранение (OI-fin-16) — **ПЛАН**.

### CORPORATE_CLIENT
- Кабинет в extra-хабе — **ЧАСТИЧНО**; документооборот (счета/акты) — **ПЛАН**.

### ADMIN / SUPER_ADMIN
- Кабинет — **В КОДЕ** (было: `admin-dashboard.tsx` + 20+ табов): заказы, товары, верификация кондитеров/поставщиков/организаций, CRM (лиды/клиенты/тикеты), fraud-monitor, ops-center, incidents, maintenance, email, CMS-табы, media-moderation, antifraud, security, n8n-automation.
- Финансовый контур из ревью (ledger-браузер, сверка с банком, payouts-очередь, эскроу-возраст, take-rate дашборд, SiteSetting комиссий с FinancialAuditLog) — **ПЛАН** (В-5, P0 на волну 2).
- `admin-extra-tabs.tsx` / `admin-extra-tabs-2.tsx` — **В КОДЕ** (было, подключены в admin-dashboard).

### MODERATOR / SUPPORT
- Кабинеты — **В КОДЕ** (было: `ModeratorDashboardFull`, `SupportDashboard`/`OperatorDashboard` в extra-хабе).
- Матрица источников очереди, шаблоны, статистика решений — **ЧАСТИЧНО** (`canned_responses`, эскалации есть).

### NUTRITIONIST / CERTIFICATION_AGENT / QUALITY_INSPECTOR / INSPECTOR
- Кабинеты в extra-хабе — **ЧАСТИЧНО**; чек-листы с evidence, «повышенный холд» (REC-fin-5), прайс сертификации (OI-fin-17) — **ПЛАН**.

### TASTER / BLOGGER / COPYWRITER / RECIPE_DEVELOPER
- Кабинеты — **В КОДЕ** (было: `TasterDashboard`, `BloggerDashboard`, `CopywriterDashboard`, `RecipeDeveloperDashboard` в extra-хабе).
- RECIPE_DEVELOPER: «кто принял рецепт к производству» — **ЧАСТИЧНО** (данные появились после 0092; отображение в кабинете разработчика — ПЛАН).

### LOYALTY_PARTNER / FRANCHISEE
- Кабинеты — **В КОДЕ** (было: `LoyaltyPartnerDashboard` (v2-хаб), `FranchiseeDashboard`).
- Эскроу франшизы (OI-fin-18) — до решения владельца кабинет франчайзи без финансовых графиков — **ПЛАН**.

---

## В. Новые сквозные разделы — статус

| # | Раздел | Статус |
|---|---|---|
| В-1 | Карта «роль → текущий view → целевой кабинет → статус» | ПЛАН (данные собраны в A-2, нужна таблица в каноне) |
| В-2 | Кросс-ролевые E2E journeys (7 сценариев) | ПЛАН |
| В-3 | Матрица уведомлений (34 шаблона × канал × override) | ПЛАН |
| В-4 | Мульти-роли и переключение кабинетов | ПЛАН (pickPrimaryRole в коде есть; UI-переключателя нет) |
| В-5 | Финансовые блоки кабинетов (кто что видит, из какой таблицы) | ПЛАН (P0 волна 2: CONFECTIONER детализация + ADMIN ledger) |
| В-6 | RBAC-матрица (≥40 строк: роль × действие × сущность × scope) | ПЛАН (серверные гварды есть в API; таблицы в каноне нет) |
| В-7 | Техконтракт DashboardShell | ЧАСТИЧНО: каркас в `_shared.tsx` (2 layout-варианта, EmptyState, статы, ошибки); нет: per-role manifest как данные, EscrowBadge/MoneyCell/KpiCard, единый API-контракт `/api/dashboard/{role}/...` |
| В-8 | KPI кабинетов (3–5 на роль) | ПЛАН |
| В-9 | Жизненный цикл кабинета (verification gating) | ЧАСТИЧНО: `VerificationStatusBanner` есть, подключён только в легаси v1-кондитере; в v2-кабинеты не вставлен; trust levels/суспензия — ПЛАН |
| В-10 | Приватность и данные (152-ФЗ, consent, PII-маскирование) | ПЛАН (`user_consent_events` в схеме есть) |
| В-11 | Мобильный паритет (матрица кабинет × экран) | ПЛАН |
| В-12 | Событийная шина (событие → workflow → подписчики) | ПЛАН (26 workflow в коде есть) |

---

## Г. Дорожная карта (актуализировано после волны 1)

### Волна 2 (следующий релиз, P0)
1. **Финансовые блоки кабинетов** (В-5): детализация эскроу/выплат/налогов у кондитера в v2; финансовый таб ADMIN (ledger-браузер, payouts-очередь, эскроу-возраст, take-rate).
2. **В-9**: вставить `VerificationStatusBanner` во все v2-кабинеты (сейчас только легаси v1).
4. **В-4**: переключатель активной роли в header (данные pickPrimaryRole уже есть).
5. Применить **0092** в dev/прод + перегенерировать `types.generated.ts`.
6. **Блокеры из financial-model.md**: OI-fin-1 (BASIC 12/15 — запрет продажи тарифа до решения), OI-fin-3 (скрыть витрину платных рецептов), OI-fin-12 (курьер — пометка «предварительно»), OI-fin-18 (франчайзи без фин. графиков).

### Волна 3 (P1)
- В-2 (journeys), В-3 (уведомления), В-6 (RBAC-матрица), В-1 (gap-карта в каноне).
- Оставшееся из Б: геймификация CUSTOMER, черновики конструктора, сертификаты «полученные мной», подписочные контракты SUPPLIER, кабинеты-детали (PICKUP_POINT SLA, CORPORATE документооборот).

### Волна 4 (P2)
- В-8/В-10/В-11/В-12, SimpleX у покупателей, AR, live-стримы.

### Чистка (ЗАВЕРШЕНА 2026-12-04)
- ~~`confectioner-payment-tax-tab.tsx` — компонент-сирота~~ → удалён (+5 сирот: atelier/lessons/channel/extra-tabs ×2, всего −~3900 строк).
- ~~Судьба v1-кабинетов~~ → /dashboard уже на v2, дублёры удалены (см. A-9).

---

## История версий

- **v2.1 (2026-12-04)**: A-9 закрыт полностью (три точки входа рендерят единый набор кабинетов; устранён перемаунт dynamic() в route-fallback; сироты-вкладки v1 удалены).
- **v2.0 (2026-12-01)**: документ переведён в формат «статус внедрения»; зафиксирована волна 1 (подписки CUSTOMER, принятые рецепты CONFECTIONER, миграция 0092, DashboardShell-база); добавлены факты A-8 (schema drift, исправлен) и A-9 (двойной путь рендера v1/v2); дорожная карта актуализирована.
- **v1.0–v1.1 (2026-12-01)**: первичное ревью канон-документа против кода (правки фактов, дополнения по ролям, сквозные разделы, приоритеты).
