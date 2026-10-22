# LOCAL DEPLOYMENT READINESS — итоговый отчёт

> Дата: 2026-10-22 · Ветка: `release-candidate/gate-20` · Проверенный HEAD: **`52e00d0`**
> Резервная точка: ветка `backup/local-deploy-readiness` + tag `local-deploy-baseline` @ `028b6f8`
> Цепочка: `028b6f8` → `31b7cce` (build-fix TFA) → `69b903f` (журнал 0064) → `9665eb1` (recovery 0065 + backup) → `0ed0e27` (docs) → `4671edd` (tsc) → `52e00d0` (worklog)
> Push / merge / deploy / публикация домена / боевые платежи — **не выполнялись**.

---

## 1. Точный проверенный HEAD

`52e00d0` (дерево чистое; production-сборка собрана из этого кода с
`NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3000` и обслуживается на :3000).
Исходное состояние `028b6f8` подтверждено существующим коммитом Gate 22; Protected
файлы 4/4 на baseline (cb23e5dd/06b49c3c/f6c52a42/ec9f8efc) — проверено до и после работ.

## 2. Production build, тесты, smoke

| Проверка | Результат |
|---|---|
| lint / tsc | 0 / 0 |
| Vitest (полный) | **78 файлов, 1274/1274** |
| Chat runtime gate | **48/48** |
| **Production build** | **SUCCESS, exit 0** — впервые в истории проекта: Turbopack 52s (холодная) / 17s (тёплая), TypeScript 37s/6s, **233 static pages**, `.next/standalone` 201MB. Команда: `NODE_OPTIONS="--max-old-space-size=2800" bun run build` (воспроизводимо в 4GB-среде, OOM не было ни в одной из 4 сборок) |
| Standalone старт | `/api/health`, `/`, `/catalog`, `/api/recipes/marketplace` → 200 |
| **E2E против production build** | **250 passed / 0 продуктовых падений**: smoke 20, auth-flow 28, full-flow 70, integration 18, regional 26, recipe-purchase 14, api-v2 74 (чанками). 2 известных отклонения — см. §4 |
| Smoke-скрипт | `scripts/deployment/smoke-local.mjs` — **9/9** (против dev и против prod) |
| Секреты | `scan-evidence`: real=0 |
| Бэкап-цикл | dump (604 строки/231 таблица) → клон `TEMPLATE` → restore → **VERIFY PASS** |

Сборка изначально падала: Gate-22 fail-closed TFA-ключ бросал на module-load во время
collect page data. Исправлено ленивой инициализацией (`31b7cce`), fail-closed сохранён
на первой 2FA-операции.

## 3. Что запущено и проверено (фактическое состояние)

| Сервис | Состояние | Проверка |
|---|---|---|
| **web (production standalone)** | :3000, обслуживает | smoke 9/9 |
| PostgreSQL (embedded) | :54329, 64/64 миграций в ledger | health + REST-запросы |
| chat (Socket.IO) | :3030 | /health ok, gate 48/48 |
| n8n-receiver (dev-стаб) | :5678 | /healthz ok |
| Ollama | **не запущен** (в песочнице нет) | деградация проверена живьём: AI-запрос 0.97s → rule-based fallback, HTTP 200 |

Docker-контейнеры в песочнице не запускаются (нет демона) — режим B задокументирован
из существующего стека (`docker-compose.yml`: web/migrator/db/pgbouncer/redis/meili/chat/n8n/caddy;
`web` публикует только `127.0.0.1:3000`; профили simplex/mail опциональны).

## 4. Функции: работают / не работают / не проверены

**Работают (доказано фактами, не моками):**
- auth: регистрация/вход/выход (E2E 28) + **восстановление доступа — было полным
  пробелом, реализовано** (0065 + 2 эндпоинта + CSRF-исключение): 7/7 живой цикл
  (токен → смена → вход → replay-отказ → no user-enumeration → откат).
- Товары: создание/медиа/модерация — product-media-verify 63/63.
- Заказ + серверная цена: checkout-idempotency 15/15 + full-flow 70/70.
- Статусы заказа: order-lifecycle 81/81; чат — gate 48/48.
- Рецепты/склад: recipe E2E 14/14 (prod), инвентарь — конкурентные списания 8/8.
- **Финансовый журнал кондитера — был главным пробелом, закрыт**: миграция 0064 —
  каждая money-RPC (escrow-release, add, deduct) пишет строку журнала В ТОЙ ЖЕ
  SQL-транзакции; типы escrow_release/payout_reserve/payout_reject_refund/
  manual_adjustment/escrow_release_compensation; touch-точки приложения
  параметризованы; `GET /api/confectioner/transactions` c on-line сверкой;
  инвариант `sum(журнал)==balance` GREEN по всем кондитерам (baseline сид-данных
  закрыт `--fix-baseline`); сквозной cron→RPC→журнал PASS; повторный cron не задваивает.
- Права/приватность файлов: storage-privacy 13/13 (Gate 22) + product-media 63/63.
- Ошибки интеграций: Supabase — fail-closed пути (Gate 22); n8n — fail-safe +
  dead-letter + replay (дедуп eventId end-to-end); **Ollama — живой тест деградации**.

**Не работают / отклонения:**
- Боевые платежи: отсутствуют ключи — checkout честно 503 до создания заказа
  (fail-closed, не притворяется успехом). `mock_*` в prod-режиме отклоняется —
  2 E2E-теста payment-webhook ожидают dev-поведение (неподписанный webhook в prod
  корректно 401 по IP-allowlist — это by-design, не дефект).
- SMTP: не настроен — recovery работает в local/server-log режимах (задокументировано).

**Не проверены:** нагрузочные профили; мобильные реальные устройства; Docker-режим B
(нет демона в песочнице — команды задокументированы, не исполнены); боевые YooKassa/n8n/Telegram.

## 5. Миграции

Ожидающих применения **нет**: ledger `schema_migrations` = 64 = 64 файла
(0063 loyalty-идемпотентность, **0064 финансовый журнал**, **0065 recovery-токены** —
новые, применены через ledger-механизм). Демо-БД и свежие развёртывания получают
одинаковую схему (migrator идемпотентен, fail-fast).

## 6. Риски потери данных / финансовых расхождений

| Риск | Статус |
|---|---|
| Дрейф баланса кондитера (главный риск Gate 22) | **закрыт**: журнал в транзакции + инвариант-сверка в API и верификаторах |
| Operations до 0064 | baseline-строки записаны (демо-БД); на новой БД не актуально |
| Потеря БД | цикл backup→restore→verify проверен; регламент в BACKUP_AND_RESTORE.md; storage-файлы — вне дампа (копировать каталог/бакет) |
| Двойные списания | исключены: escrow CAS-claim, redeem 0063 (живая гонка PASS), payout-резерв CAS |
| Repeat cron | идемпотентен (проверено: журнал не задваивается) |
| Остаточные | ledger не покрывает операции ДО 0064 на уже-работавших БД без baseline-фикса; антифрод-лимит логина 20/час/IP персистентен — тест-инструменты исчерпывают бюджет (не риск продакшена) |

## 7. Точные команды запуска (владелец)

Режим A (локальная разработка/приёмка):

```bash
bun install && (cd mini-services/chat-server && bun install) && (cd mini-services/n8n-receiver && bun install)
node scripts/db/setup.mjs                                          # PG + 64 миграций + демо + .env.local
node scripts/lib/dev-process-manager.mjs ensure-next --port 3000
set -a && source .env.local && set +a
node scripts/lib/dev-process-manager.mjs ensure-chat --port 3030
node mini-services/n8n-receiver/index.ts &                         # опционально
node scripts/deployment/smoke-local.mjs                            # SMOKE PASS 9/9
```

Режим B (production-like Docker) и обновление — `docs/deployment/LOCAL_DEPLOYMENT.md` §2/§4:
`cp .env.production.example .env.production` (заполнить 12 обязательных) →
`docker compose build web` → `docker compose up -d db pgbouncer redis meilisearch` →
`docker compose up migrator` → `docker compose up -d web chat n8n caddy` → smoke.
Production standalone без Docker: `NEXT_PUBLIC_SUPABASE_URL=<origin> bun run build`
(**инлайнится при сборке** — см. ENVIRONMENT_VARIABLES.md §4) → `node .next/standalone/server.js`.

## 8. Готовность по уровням

| Уровень | Статус | Условия |
|---|---|---|
| Локальная разработка | **GO** | работает сейчас (режим A) |
| Локальная приёмка (сценарии с реальными данными) | **GO** | production standalone :3000 + Smoke/верификаторы; сменить/удалить демо-аккаунты перед чужими данными |
| Ограниченный запуск (знакомые пользователи) | **GO WITH CONDITIONS** | режим B на ПК/сервере; SMTP (email-recovery в prod); ночной бэкап по регламенту; платежи: тестовый контур YooKassa (боевые — отдельно); Ollama опциональна |
| Публичный production (conditera.ru) | **NOT READY** | весь чек-лист DOMAIN_AND_EXPOSURE.md §5: DNS/HTTPS, боевые ключи YooKassa+проверка провайдера, публикация — отдельное решение владельца |

---
Подтверждение: push/merge/deploy не выполнялись; резервная точка `backup/local-deploy-readiness`
позволяет вернуться к `028b6f8` в любой момент. Worklog: запись LDR-final.
