# Аудит финансового контура: два журнала, один баланс (MONEY-1)

Дата: 2026-12-07. Статус: расследование завершено, исправления 0102 применены локально, проданы в ветку main.
Доказательства: `docs/evidence/money-ledgers/` (логи зондов), зонды `scripts/db/probe-overload-resolution.mjs`, `scripts/db/probe-ledger-reconciliation.mjs`.

## 1. Постановка

В живой PostgreSQL 17 одновременно существуют:

| Объект | Природа | Создан |
|---|---|---|
| `financial_ledger` | append-only журнал **платформенных** финансовых операций | 0063a |
| `confectioner_transactions` | append-only журнал **движений баланса продавца** | 0017, пишется с 0038 |
| `confectioners.balance` | изменяемый остаток продавца (integer) | 0017 |
| RPC `release_escrow_order` | выпуск эскроу: меняет баланс, пишет confectioner_transactions, НЕ пишет financial_ledger | 0037, тело 0038 |

Вопрос аудита: «одна выплата продавцу не имеет единого финансового владельца». Исправлять простым удалением одного из журналов нельзя — нужно установить все точки вызова, ограничения и исторические обязательства.

## 2. Установленный факт-владелец каждой сущности

### 2.1 Платформенный журнал `financial_ledger` (0063a)

- **Владелец контура:** жизненный цикл платежа/возврата на стороне платформы.
- **Дизайн (0063a, docs/pay/PAY-2-DESIGN.md §2):** журнал **не двигает деньги**, записи пишутся **после факта**, дедуп по `uq_financial_ledger_idem_key` (idempotency_key, частичный UNIQUE). RLS: только service_role.
- **Писатели SQL:** единственная функция `record_financial_entry` (service_role) — **SQL-путями не вызывается** (ни одна миграция/функция её не зовёт).
- **Писатели приложения** (`recordFinancialEntrySafe`, fail-safe):
  - `/api/checkout` → `payment_created` (amount 0, key `pay-created:*`);
  - `/api/payment/webhook` → `payment_succeeded` (+amount, key `pay-succeeded:*`), `payment_canceled`, `refund_confirmed`;
  - `/api/payment/refund` → `refund_requested`, `refund_sent`, `refund_send_failed`, `refund_confirmed`.
- **Ограничение:** CHECK `financial_ledger_entry_type_check` — до 0102 допускал ТОЛЬКО платёжные/возвратные типы. Связи: FK payment_id→payments, refund_id→refunds, order_id (без FK).

### 2.2 Журнал продавца `confectioner_transactions` (0038)

- **Владелец контура:** движения баланса продавца в той же транзакции, что и само движение (атомарность ledger).
- **Писатели (SQL, все SECURITY DEFINER, гранты service_role с 0038):**
  - `add_confectioner_balance(text,int,text,text,jsonb)` — 5-арг оверлоад 0038;
  - `deduct_confectioner_balance(text,int,text,text,jsonb)` — FOR UPDATE + проверка достаточности;
  - `release_escrow_order(uuid,text,int)` — 0038-тело, тип `escrow_release`.
- **Таксономия типов (0038):** `escrow_release | payout_reserve | payout_reject_refund | payout_reserve_compensation | opening_balance | credit | debit`.
- **Ограничения:** PK id (текст `txn_*`), FK confectionerId→confectioners **NOT VALID** (легаси), balanceAfter без ограничения связи с balance.

### 2.3 Вывод о модели

Это **не два дубликата одного учёта**, а два журнала с разными охватами:
- `financial_ledger` = платформа (приход от клиента, возврат клиенту);
- `confectioner_transactions` = продавец (начисление/резерв/возврат резерва).

**Реальный разрыв** (подтверждён): платформенный журнал не знал об **оттоке продавцу** (выпуск эскроу). Факт «продавцу начислено» существовал только в журнале продавца → сверка «пришло − отдано» по платформенному журналу была невозможна. Закрыто 0102: тип `escrow_released` (−payout), пишет cron/escrow-release после факта.

## 3. Полный реестр точек вызова (все найдены, дубликатов нет)

| Точка | RPC | Статус до 0102 |
|---|---|---|
| `/api/cron/escrow-release` (pay3b путь) | `release_escrow_order(order.id, conf.id, payout)` | работал; журнал продавца писал, платформенный — нет |
| `/api/cron/escrow-release` (fallback, PGRST202) | CAS-цикл напрямую по confectioners | **вообще без журналов** (легаси-путь, только при не-применённой 0037) |
| `/api/admin/payouts` [reject] | `add_conference_balance(p_conference_id, p_amount)` — 2-арг | **ERROR 42725 / PGRST201** — неоднозначный вызов |
| `/api/payouts/request` [создание, резерв] | `deduct_conference_balance(…, p_amount)` — 2-арг | работал (deduct имеет 1 сигнатуру), но журнал с дефолтом 'debit', orderId NULL |
| `/api/payouts/request` [reserve race, компенсация] | `add_conference_balance(…, p_amount)` — 2-арг | **ERROR 42725 / PGRST201** — неоднозначный вызов |
| scripts/verify-*.ts | вызовы в PGlite-фикстурах | тестовые harness'ы, не прод |

Исторические обязательства: в живой локальной БД оба журнала **пусты** (0 строк) — размазанных исторических записей нет. Состояние прода неизвестно (недоступен) — при восстановлении доступности применить 0102 через harness и прогнать сверку (§6).

## 4. Доказанный дефект: неоднозначность 2-арг вызова add_conference_balance

**Механика.** Два оверлоада: 0013 `(text, integer)` и 0038 `(text, integer, text default, text default, jsonb default)`. PG-резолюция при вызове с 2 аргументами находит **обе** сигнатуры (дефолты делают 5-арг совместимой) → `ERROR 42725 function ... is not unique`. Через PostgREST — PGRST201/500.

**Эмпирика (scripts/db/probe-overload-resolution.mjs, фикстуры в транзакции + ROLLBACK):**
- ДО 0102: `T1: ERROR 42725: function public.add_confectioner_balance(p_conference_id => text, p_amount => integer) is not unique`
- ПОСЛЕ 0102: `T1: OK: new_balance=105, journal_rows=1`; `T2 (5-арг, p_type='payout_reject_refund'): OK … type=payout_reject_refund`

**Последствия до фикса:** оба компенсационных пути (возврат резерва при admin reject; компенсация при reserve race) **всегда падали** в «РУЧНАЯ СВЕРКА»: резерв не возвращался, типы журнала `payout_reject_refund` / `payout_reserve_compensation`, спроектированные 0038 именно для этих путей, не записывались ни разу.

**Прецедент внутри репозитория:** миграция **0094** чинила ИДЕНТИЧНЫЙ дефект для `deduct_conference_balance` тем же решением (DROP 2-арг оверлоада), но на `add_conference_balance` фикс не перенесли. 0102 завершает этот фикс.

**Фикс 0102:** `DROP FUNCTION IF EXISTS public.add_confectioner_balance(TEXT, INTEGER)` + контрольный DO-блок (ровно 1 сигнатура, именно 0038-тело). Код вызовов переведён на явную 5-арг форму с правильными p_type. ROLLBACK-план (тело 0013) — в шапке 0102; возврат оверлоада возвращает и неоднозначность, отмечено.

**Дополнительно выровнено:** резерв в `/api/payouts/request` теперь пишет `p_type='payout_reserve'` + `p_order_id=<заявка>` (прежде дефолт 'debit' с NULL — резерв был неотличим от произвольного дебета).

## 5. Ограничения и самовосстановление журнала

- Проводка `escrow_released` пишется **после факта** (инвариант 0063a: журнал не двигает деньги), fail-safe (ошибка журнала не ломает выпуск), ключ `escrow-released:<order_id>` дедупится частичным уникальным индексом.
- Окно крэша «RPC-выпуск успешен → процесс упал до записи журнала» самовосстанавливается: payout **детерминирован** снапшотами заказа (computeOrderPayout), повторный прогон cron идёт по outcome=0-ветке и пишет недостающую проводку; дедуп не даёт дублей при параллельных воркерах.
- Знаковая модель платформенного маршрута: `sum(amount)` = приход (`payment_succeeded`) − отток продавцу (`escrow_released`) ≈ комиссия платформы. Прямые платежи кондитеру (0093) платформенный контур не проходят — их факт живёт в payments/orders/confectioner_transactions, в financial_ledger отражаются только lifecycle-записи с provider='db-only'/stub.
- Легаси-fallback (releaseEscrowLegacy) не пишет журналы вовсе — это только путь на случай НЕ-применённой 0037; в живой локальной БД 0037/0038 применены. В фоллбэке проводка financial_ledger теперь тоже пишется (recordEscrowReleasedLedger вызывается в общей точке исхода), движение баланса продавца там остаётся безжурнальным — осознанный компромисс для аварийного пути, закрывается применением 0037+0038 на инфраструктуре.

## 6. Сверка миграционного журнала с фактической схемой (запрос владельца)

Метод: `scripts/db/probe-ledger-reconciliation.mjs` — сравнение `public.schema_migrations` (леджер) с `supabase/migrations/` (диск) + фактические колонки/функции. Лог: `docs/evidence/money-ledgers/ledger-reconciliation-*.log`.

**Факты по живой локальной БД (встроенная PG 17, :54329/conditera):**

| Проверка | Результат |
|---|---|
| Леджер ↔ диск | **108 = 108**, расхождений нет (0031 в леджере есть; файлов 0164 в репозитории не существует — максимум 0101) |
| `addresses` | текст + `lat`/`lng` (8 колонок) — совпадает с кодом адресной книги |
| `orders` | `delivery_address`, `delivery_city`, `delivery_postal_code`, `delivery_lat`, `delivery_lng`, `escrow_released_at` — координаты есть оба |
| `organization_verifications` | **24 колонки** (0010: 13 базовых + 0031: +11 DaData/аудит) — полностью соответствует dadata.ts |
| `npd_status_checks` | отсутствует — и **ни в одной миграции/ни в одном файле репозитория не упоминается** (repo-wide grep: 0 совпадений). НПД-проверка в dadata.ts документирована как РУЧНАЯ (личный кабинет ФНС «Мой налог») |

**Вывод по «расхождению миграций»:**
1. «organization_verifications — только 13 колонок» и «0031 не зарегистрирована» — **не воспроизводится** на живой БД: 0031 применена и зарегистрирована, колонок 24. Число 13 — это 0010 (первоначальная схема до 0031), вероятно источник путаницы.
2. «0164 не зарегистрирована» — файла 0164 нет в репозитории вовсе, регистрировать нечего.
3. «npd_status_checks отсутствует» — да, но это не сломанная миграция, а **несуществующая функция**: ни схема, ни код её не содержат. Если владельцу нужна автоматическая проверка НПД через ФНС — это новая задача (таблица + интеграция «Мой налог»/API ФНС), а не восстановление миграции.
4. Данные.owner-отчёта, вероятно, собраны с ПРОДА (Supabase `supabase_migrations.schema_migrations`), который недоступен (TCP 443 таймауты, см. production-watch). При восстановлении доступности: прогнать `scripts/db/probe-ledger-reconciliation.mjs` против прода (DATABASE_URL прода) — скрипт параметризуется строкой подключения, отчёт дополнить прод-строками.

**Что это меняет для юридического контура:** автоматическое одобрение продавца по DaData/ФНС уже правильно требует сохранённого подтверждения (см. предыдущий цикл работ); отсутствующая таблица `npd_status_checks` не «отвалила» ничего из работающего — автоматических обращений к ФНС в коде нет.

## 7. Что продано в этом цикле

- `supabase/migrations/0102_money_journal_alignment.sql` — DROP неоднозначного оверлоада (прецедент 0094), `escrow_released` в CHECK financial_ledger, контрольные DO-гварды, ROLLBACK-план, комментарии-контракты. Применена локально, идемпотентна (повторный прогон — 0 newly applied).
- `src/app/api/admin/payouts/route.ts` — возврат резерва: явная 5-арг форма, `p_type='payout_reject_refund'`, metadata с payoutRequestId.
- `src/app/api/payouts/request/route.ts` — резерв: `p_type='payout_reserve'` + p_order_id; компенсация: `p_type='payout_reserve_compensation'` + p_order_id.
- `src/app/api/cron/escrow-release/route.ts` — `recordEscrowReleasedLedger` (−payout, key `escrow-released:<order_id>`) в обеих ветках исхода (self-heal).
- `src/lib/financial-ledger.ts` — тип `escrow_released` + документация знаковой модели.
- Зонды: `scripts/db/probe-overload-resolution.mjs`, `scripts/db/probe-ledger-reconciliation.mjs`.
- Доказательства: `docs/evidence/money-ledgers/`.

## 8. Открытые пункты (требуют владельца/прода)

1. Применение 0102 на проде (вместе с 0100/0101) — через harness после восстановления доступности.
2. Одноразовая ops-сверка прода: компенсационные пути падали с 42725 — если на проде были reject-заявки с резервом, эти резервы **не возвращались**; по log-строкам «REFUND FAILED — РУЧНАЯ СВЕРКА» / «COMPENSATION FAILED» составить список и компенсировать вручную (после 0102 RPC работает).
3. Решение о валидации NOT VALID FK confectioner_transactions.confectionerId (VALIDATE CONSTRAINT после ops-сверки легаси-строк).
4. Автоматическая проверка НПД через ФНС — новая задача (таблица + интеграция), существующим контурам не мешает.
5. Легаси-fallback безжурнален по движению баланса — закрывается гарантией применения 0037/0038 на инфраструктуре прода.
