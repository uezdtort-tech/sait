# Дополнения к «Полное описание кабинетов, профилей, дашбордов и настроек»

> Версия 1.1. Дата: 2026-12-01. Ревью документа по ролям против фактического кода.
> Основание: `src/lib/primary-role.ts` (30 ролей + GUEST/AI_ASSISTANT), prisma/schema.prisma
> (131 модель), supabase/migrations 0000–0091(+0092), n8n-workflows 01–26, financial-model.md v2.0.
> Формат: (А) правки фактов, (Б) дополнения по ролям, (В) новые сквозные разделы, (Г) приоритеты.
>
> **Статус внедрения (v1.1)**: из P0-блока Г реализовано в коде — «Мои подписки»
> CUSTOMER (таб `subscriptions` в customer-dashboard-v2 + PATCH пауза/возобновление
> в /api/subscriptions), «Принятые рецепты» CONFECTIONER (таб `recipes` в
> confectioner-dashboard-v2 + join рецепта и PATCH pause/resume/remove в
> /api/confectioner/recipe-acceptances), миграция 0092 (канонизация
> recipe_acceptances — см. A-8). DashboardShell уже существовал
> (_shared.tsx: DashboardShell / DashboardSidebarLayout / EmptyState / StatCard).

---

## А. Правки фактов (документ vs код)

| # | В документе | В коде (канон) | Что сделать |
|---|---|---|---|
| A-1 | STUDIO — отдельный кабинет | `dashboardViewByRole.STUDIO = "dashboard-confectioner"`: STUDIO рендерится в кабинет кондитера; масштаб задаёт `Confectioner.businessScale` (home/business/enterprise), команда — `TeamMember` | Пометить раздел 3 как «целевое состояние»; текущее = кабинет кондитера + организация/команда |
| A-2 | Не указан текущий статус кабинетов | Рендерятся только 7+1 view: customer, confectioner, supplier, courier, admin, recipe-developer, loyalty-partner, **dashboard-extra** (общий для 17 ролей) | Добавить gap-таблицу «роль → текущий view → целевой кабинет» (см. В-1) |
| A-3 | GUEST/AI_ASSISTANT «не имеют кабинета» | GUEST → fallback `dashboard-customer` (публичный режим read-only); AI_ASSISTANT → dashboard-extra | Описать гостевой режим: browsing + guest-cart, без выплат/личных данных |
| A-4 | QUALITY_INSPECTOR и INSPECTOR слиты | Разные роли: INSPECTOR выше в приоритете, финансовый аудит (`FinancialAuditLog`); QUALITY_INSPECTOR — производственные проверки, чек-листы, evidence | Разделить полномочия явно: кто видит деньги, кто — производство |
| A-5 | Не отражена мультит-рольность | `pickPrimaryRole` по `ROLE_PRIORITY`; пример: курьер имеет roles=[CUSTOMER, COURIER], кабинет выбирается по приоритету, не по roles[0] | Новый сквозной раздел «Мультит-роли и переключение кабинетов» (В-4) |
| A-6 | «Реальные данные (никаких MOCK)» | Точно; добавить: mock-данные допустимы только за feature-flag демо-режима (seed-gating) | Уточнить формулировку |
| A-7 | ВЕНЬ сервисных ролей | + сервисные контуры: n8n event bus (workflow 26), supabase functions (yookassa-webhook, abandoned-cart, bonus-expiry, tasting-reminder, daily-digest, send-push/email/notification, auto-close-tenders) | Добавить раздел «Системные подписчики» — кто получает какие события |
| A-8 | (добавлено при внедрении 2026-12-01) Таблица recipe_acceptances | Schema drift: миграция 0010 создала «отметки о приготовлении» (user_id/rating/photo_url), а Prisma-модель RecipeAcceptance и API-роуты (/api/confectioner/recipe-acceptances, /api/recipes/[id]/acceptances) ждут «принятые к производству» (confectioner_id/price_from/prep_days/status) — роуты молча уходили в fallback против реальной таблицы. Исправлено миграцией 0092: старая таблица переименована в recipe_cook_logs (данные сохранены), создана каноническая recipe_acceptances (snake_case, RLS) | Применить 0092 в dev/прод; перегенерировать types.generated.ts |

---

## Б. Дополнения по ролям (чего нет в документе, но есть в моделях)

### CUSTOMER
- **Мои подписки на торты** (`cake_subscriptions`: расписание, −15%, рекуррентный YooKassa, пауза/отмена) — крупный блок, в документе отсутствует.
- **Геймификация**: бейджи (`Badge`/`UserBadge`), челленджи (`Challenge`/`UserChallenge` с rewardPoints), уровень лояльности уже есть — добавить «Достижения».
- **Календарь праздников** (`user_holidays`, `holiday_reminders`): напоминания за N дней, повторяющиеся события — драйвер повторных заказов.
- **Черновики конструктора + запрос цены** (`constructor_drafts`, `price_inquiries`): сохранить черновик, разослать запрос N кондитерам, получить офферы.
- **Видео-отзывы** (`video_reviews`) и **лента видео** (`video_feed_items`) — раздел «Социальная лента».
- **Дегустации**: супабас-функция `tasting-reminder` — приглашения/подтверждения.
- **Premium-канал SimpleX** (`simplex_contacts`): E2E-чат для премиум-клиентов — настройки приватности.
- **Подарочные сертификаты**: добавить «полученные мной» + частичное погашение (`remaining_amount`).

### CONFECTIONER
- **Профиль ателье** (`confectioner_ateliers`): оборудование, команда, сертификаты, награды, техники, соцсети, график — отдельная вкладка профиля.
- **Уроки и мастер-классы** (`confectioner_lessons`, `lesson_enrollments`): платные/бесплатные, live_workshop с лимитом участников, модерация статуса, метрики.
- **Витрина рецептов** (`recipe_marketplace`: base_price, royalty_rate, premium_price) + **мои продажи** (`recipe_purchases`: роялти, entitlement). Внимание: OI-fin-3 (дефолт роялти 0.05, неаллоцированные 85%) — до решения владельца платные рецепты не запускать.
- **Принятые чужие рецепты** (`recipe_acceptances`): priceFrom/priceTo, prepDays, delivery/selfPickup, пауза — раздел «Рецепты к производству».
- **Live-стримы** (`live_streams`, `live_stream_orders`, `live_stream_messages`): продажи в эфире, атрибуция заказов.
- **Мои акции и промокоды** (`promotions` + `promo_codes` с `confectionerId`): продвижение (`is_promoted`, `promotion_budget`), аналитика views/clicks/conversions.
- **Подписчики** (`cake_subscriptions` по кондитеру): рекуррентные производства, calendar loading.
- **Опт** (`wholesale_prices`): ценовые ступени по MOQ.
- **Запросы цены** (`price_inquiries` с ответами) — рядом с переговорами.
- **Переключатель масштаба** businessScale (home/business/enterprise) — меняет сложность UI, не движки.
- **Финансы (детализация)**: эскроу-статус по каждому заказу, батч-выплаты ≤ 50 заказов с 2FA, баланс/`total_earnings`/`monthly_earnings`, налоговые отчёты по режиму (НПД вычет 10 000 ₽, лимит 2,4 млн), страховые взносы, бизнес-расходы по категориям. Ссылка: financial-model.md §5–§9.

### STUDIO (см. A-1)
- **Приглашения в команду** (`team_invitations`), задачи (`team_tasks`), события (`team_events`), activity log (`team_activity_log`).
- **Верификация организации** (`organization_verifications`: статус, trigger, документы).
- Централизованные рецептуры + региональные переопределения — подтвердить в коде перед описанием (наличие филиалов как отдельных Confectioner-профилей с общим владельцем).

### SUPPLIER
- **RecurringOrder** (regular поставки weekly/biweekly/monthly, next_run_at) — «Подписочные контракты».
- **Оптовые цены** (`wholesale_prices`) — владелец ступеней.
- Складские движения и низкие остатки — уже есть; добавить **прогноз спроса** (n8n 08-demand-forecasting) как источник рекомендаций.

### COURIER
- Трекинг (`courier_location`, `order_tracking`) — уже есть; добавить **финансовый раздел с флагом**: ставка выплаты курьеру не закреплена (OI-fin-12 в financial-model.md) — до решения раздел «Заработок» показывает расчётные суммы с пометкой «предварительно».
- Код/фото передачи — подтвердить контракт (photo proof уже в карточке заказа).

### VENUE_OWNER
- **Комиссия площадки** — контракты с `commission_percent` (5–15% в данных) — финансовая линия R13, отсутствует в financial-model: добавить как линию «комиссия за приведённые заказы (площадки/клубы)».
- Бронирования (`venue_bookings`, миграция 0033): слоты, подтверждение, загрузка.

### EVENT_ORGANIZER
- **Тендеры** (`tenders`, миграция 0007 + авто-закрытие `auto-close-tenders`): создание, офферы, expiry (миграция 0085 offer_expiry), выбор победителя. В документе «Запросы предложений» — уточнить термин «Тендеры» и добавить авто-закрытие.

### PICKUP_POINT
- **Хранение и просрочки**: SLA хранения, статус выдачи, журнал передачи; финансовая линия «комиссия за хранение» (в financial-model отсутствует — OI-fin-16: закрепить ставку и периодичность).

### CORPORATE_CLIENT
- Мультиточечные заказы, повторные заказы (`recurring_orders` по заказчику), согласования; **документооборот**: счета/акты — привязать к заказам B2B.

### ADMIN / SUPER_ADMIN
- **Финансовый контур**: `financial_ledger` (append-only, знаки +/−), сверка с банком (`scripts/reconcile-payments.ts` — ежедневный регламент), payouts-очередь (approved→processing→completed), эскроу-возраст, take-rate дашборд (financial-plan §5), SiteSetting комиссий (`tariff_*_commission`, `yookassa_commission`, `escrow_hold_hours`) с записью изменений в `FinancialAuditLog`.
- **Опс-центр**: `operator_escalations` (SLA, пики), `order_fraud_log`, чёрный список (`blacklist`), инциденты/тех-работы (`maintenance_log`, миграция 0079 diagnostics_incidents).
- **Модерационные правила**: `moderation_rules` (авто-статусы) — настройка порогов AI-модерации.
- **CMS-контуры**: `cms_sections`/`cms_section_blocks`, версии+аудит (0082), `media_files` (реестр, approved-only immutable cache), `image_processing_queue` (мониторинг отставаний).
- **AI-контуры**: `ai_learning_profiles`/`ai_learning_logs`, `conversation_memory`, n8n 23 (AI-онбординг кондитера), 24 (AI-модерация начинок), 25 (умный поиск торта).
- **Промо-кампании**: `promo_campaigns`/`promo_code_usage` — атрибуция (Blogger/Lead).
- **Реферальные программы** и **сертификационный прайс** — управляемые параметры.

### MODERATOR
- Источники очереди: отзывы, видео-отзывы, рецепты (статус-поля 0076), уроки, каналы (`channel_moderation` 0017b), сообщения (`message_reports`), начинки (`fillings` + AI-пре-модерация n8n 24), товары.
- Эскалация в ops-center; шаблоны (`canned_responses`); статистика решений по модератору.

### SUPPORT
- `support_tickets`/`ticket_messages` (приоритет/категория/SLA), `leads` (CRM-воронка: source/stage), `customer_interactions` (таймлайн клиента), эскалации в чатах (`chat-escalations.ts`), оператор-центр.
- **Мультит-доступ**: SUPPORT читает заказ/платёж, но НЕ может двигать деньги (RBAC §16 financial-model).

### NUTRITIONIST
- Экспертная проверка начинок (`fillings`: КБЖУ, аллергены, статус), публикации, консультации; связь с 24-м workflow (AI черновик → человек утверждает).

### CERTIFICATION_AGENT / QUALITY_INSPECTOR / INSPECTOR
- Сертификация: заявки, PDF-хранение, напоминания о продлении (n8n 18), прайс (финансовая линия «сертификация» — OI-fin-17: комиссия платформы с сертификатов).
- Проверки: чек-листы, evidence-фото, акты нарушений, «повышенный холд» по рекомендации (REC-fin-5).

### TASTER / BLOGGER / COPYWRITER / RECIPE_DEVELOPER
- TASTER: назначение на дегустации (n8n 19), reminders (`tasting-reminder`), заключения, статус дегустационного контура.
- BLOGGER: промо-кампании, атрибуция по `promo_code_usage`, лиды по источникам, роялти.
- RECIPE_DEVELOPER: лицензии/роялти (`recipe_purchases.royalty_amount`), кто принял рецепт к производству (`recipe_acceptances` по рецепту), версии рецептов (`recipe_children`/versions, фикция приобретённой версии Q-3.2).
- COPYWRITER: задания, контент CMS, черновики/версии.

### LOYALTY_PARTNER / FRANCHISEE
- FRANCHISEE: `franchisee_profiles.royalty_rate`, отчётность региона (n8n 20), **эскроу франшизы** (миграция 0011_rbac_franchise_escrow — есть в схеме, в финансовой модели не описан: OI-fin-18 — что хранится в эскроу франшизы и по каким правилам релиза), локальные правила, локальные исполнители.
- LOYALTY_PARTNER: купоны, сегменты, отчёты по кампании (конверсия/повторные).

---

## В. Новые сквозные разделы документа

**В-1. Карта «роль → текущий view → целевой кабинет → статус»** (разрыв A-2):
таблица 30 ролей: текущий view из `dashboardViewByRole` (7 реализовано, 17 в
dashboard-extra), целевой кабинет из документа, статус (готов/частично/нет),
приоритет. Источник правды — код, не документ.

**В-2. Кросс-ролевые сценарии (E2E journeys)** — по 5–8 шагов, для каждого шага
роль + экран + API + событие:
1. «Заказ торта»: customer (builder/cart/checkout) → payment webhook → confectioner
   (принятие) → production → courier/pickup → delivery → escrow 24ч → payout.
2. «Торг и согласование»: NEGOTIATING → counter → accept → пересчёт total.
3. «Спор/возврат»: refund request → reserve_refund → yookassa refund → ledger.
4. «Платный рецепт»: публикация (модерация) → покупка → entitlement → роялти.
5. «Сертификация»: заявка → оплата → PDF → напоминание о продлении.
6. «Франшиза-месяц»: отчёт региона → роялти → сверка.
7. «Онбординг кондитера»: регистрация → верификация (AI n8n 23 + человек) → approved → первый заказ.
Для каждого сценария — владелец SLA и метрика успеха.

**В-3. Матрица уведомлений** (источник — enum `NotificationTemplate`, 34 шаблона):
событие × роль-получатель × канал (email/sms/push/in_app/telegram) ×
`notification_preferences` override. Пример: ORDER_CREATED → кондитеру (push+tg);
PAYMENT_SUCCEEDED → покупателю (email); BONUS_EXPIRING → покупателю (push, за 7 дней).

**В-4. Мультит-роли и переключение кабинетов**: primary-role по `ROLE_PRIORITY`,
ручное переключение активной роли (переключатель в header), скоупы данных по
каждой роли, защита от конфликта прав (курьер ≠ владелец заказа при доставке).

**В-5. Финансовые блоки кабинетов**: для каждой роли — какие денежные сущности
видны и какие действия разрешены; сверка с financial-model.md (строки §3 R1–R12,
§7 payouts, §9 налоги) + таблица «кто видит сумму → из какой таблицы».

**В-6. RBAC-матрица** (роль × действие × сущность × scope): не менее 40 строк;
обязательные колонки: ownership (свой/организации/региона/глобальный),
state-gating (статус заказа/верификации), серверная проверка (`role + organization
+ ownership + state`) — уже сформулировано в документе, нужна таблица.

**В-7. Техконтракт DashboardShell**: слоты (Header/Nav/Tabs/Content/Actions),
навигация как данные (per-role manifest: ключ, иконка, permission, badge-счётчик),
единые компоненты (KpiCard, StatusBadge, EscrowBadge, MoneyCell, EmptyState,
DataTable), API-контракт `/api/dashboard/{role}/...` (формат {data, meta},
pagination, Idempotency-Key на мутациях, rate limits), skeleton/error
(`dashboard/error.tsx`), a11y-минимум, mobile parity.

**В-8. KPI кабинетов** (по 3–5 на роль): customer (конверсия в повторный заказ,
доля бустов), confectioner (accept rate, response time, refund rate, take rate
эффективности тарифа), courier (on-time %, TAT), support (FRT/ART, CSAT),
admin (GMV, take rate, refund rate, payout TAT, reconciliation divergencies).

**В-9. Жизненный цикл кабинета**: verificationStatus gating (pending → limited
read-only; rejected → причина + доработка), trust levels, суспензия/блокировка
(`is_blocked` fail-closed), повторная верификация; вход без верификации — что
видно, что скрыто (по ролям).

**В-10. Приватность и данные**: 152-ФЗ — экспорт/удаление данных по запросу,
`user_consent_events` (лог согласий 0061a), retention чатов/медиа, PII-маскирование
в админке (телефон/email частично), журнал доступов сотрудников к персональным данным.

**В-11. Мобильный паритет**: матрица «кабинет × раздел» vs экраны `mobile-app`
(30+ экранов уже есть: заказы, чаты, лояльность, AR-просмотр, биометрия),
расхождения desktop/mobile, touch-target ≥ 44px.

**В-12. Событийная шина**: таблица «событие → n8n workflow → подписчики-роли →
действие» (26 workflow: abandoned-cart, weekly-digest, expiring-bonuses, backup,
crm-integration, content-moderation, dynamic-pricing, inventory-management,
delivery-management, report-generation, re-engagement, certification-reminders,
taster-assignment, franchisee-reports, pp-certification, event-bus, AI-онбординг,
AI-модерация начинок, AI-поиск торта).

---

## Г. Приоритет внедрения дополнений

| Приоритет | Что |
|---|---|
| P0 (в тот же релиз, что P0-кабинеты) | В-1 (gap-карта), A-1/A-2 правки, В-4 (мультит-роли), В-9 (gating), финансовые блоки CONFECTIONER/ADMIN (В-5), «Мои подписки» CUSTOMER, «Принятые рецепты» CONFECTIONER |
| P1 | В-2 (journeys), В-3 (уведомления), В-6 (RBAC-матрица), В-7 (DashboardShell), уроки/ателье кондитера, тендеры, бронирования площадок |
| P2 | В-8/В-10/В-11/В-12, SimpleX-канал, AR, live-стримы, геймификация |

Отдельно: **блокеры из financial-model.md**, которые влияют на кабинеты: OI-fin-3 (рецепты)
— скрыть витрину платных рецептов до решения; OI-fin-1 (BASIC 12/15) — запрет
продажи тарифа; OI-fin-12 (курьер) — пометка «предварительно» в кабинете курьера;
OI-fin-18 (эскроу франшизы) — до решения кабинет франчайзи без финансовых графиков.
