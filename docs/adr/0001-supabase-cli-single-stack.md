# ADR 0001 — Единый Supabase-стек: отказ от split-brain двух PostgreSQL

- Статус: принято (владелец: «удалить дублирование! Все разворачиваем в SUPABASE CLI»)
- Дата: 2026-12
- Затрагивает: docker-compose.yml, docker-compose.supabase.yml,
  .github/workflows/staging-deploy.yml, supabase/migrations, .env.production
  (со стороны владельца), src/app/storage/v1/[...path]/route.ts

## КОНТЕКСТ

В прод-композе существовал split-brain — два параллельных PostgreSQL-стека:

1. **App-стек (docker-compose.yml):** `conditera-db` (postgres:17-alpine,
   том `postgres_data_v17`) + `conditera-pgbouncer` (pgbouncer:1.25,
   transaction-pool) + `conditera-migrator` (init-контейнер,
   init-scripts/01-apply-migrations.sh, журнал `public.schema_migrations`).
   К нему были привязаны `DATABASE_URL`/`DIRECT_DATABASE_URL` сервиса web.
2. **Supabase-стек (docker-compose.supabase.yml):** `supabase-db` (единый
   Supabase Runtime PG17) + Kong/GoTrue/PostgREST/Realtime/**Storage**/
   Studio/pooler (Supavisor) + `supabase-app-migrator` (тот же журнал
   `public.schema_migrations`, применяется ПОСЛЕ healthy storage-api).
   К нему шёл `SUPABASE_INTERNAL_URL` (auth/rest/storage через Kong).

Следствия split-brain: двойной расход RAM (2×postgres + 2×пулер),
расхождение схем (часть миграций — в conditera-db, RLS на storage.* — только
в supabase-db), неоднозначный источник истины для бэкапов, а контейнер
supabase-storage простаивал: трафик `/storage/v1` перехватывал локальный
шим приложения, файлы лежали на диске web-контейнера.

Отдельные каналы были и у автоматизаций/миграций: `migrator` запускался в CI
отдельно от стека, n8n сосуществовал с mini-services/cron-runner (dev).

## РЕШЕНИЕ

Единая точка истины — **Supabase-стек**. Апп-сервисы не имеют своей СУБД.

1. **docker-compose.yml содержит только app-сервисы** (web, redis,
   meilisearch, chat-service, n8n, caddy, smp-server, simplex-bridge, mailu).
   УДАЛЕНО: `db` (conditera-db), `pgbouncer` (conditera-pgbouncer),
   `migrator` (conditera-migrator), том `postgres_data_v17`.
2. **Запуск — одним проектом:**
   `docker compose -f docker-compose.yml -f docker-compose.supabase.yml up -d`.
   Обе сети называются `conditera-net` → при слиянии это ОДНА общая сеть,
   web напрямую видит `supabase-db` / `supabase-storage` / `supabase-kong`.
3. **Строка подключения:** `DATABASE_URL`/`DIRECT_DATABASE_URL` web =
   `${SUPABASE_DATABASE_URL:?set in .env.production}` — владельцем задаётся
   от `supabase-db`/`supabase-pooler` (Supavisor). `.env.production`
   (не коммитится) пополняется: `SUPABASE_DATABASE_URL`,
   `STORAGE_UPSTREAM_URL` (см. отчёт задачи 4-d).
4. **Миграции — единственный путь:** `supabase/migrations/*.sql` через
   `supabase-app-migrator` (init-scripts/01-apply-migrations.sh,
   fail-fast, журнал `public.schema_migrations`). Локальный движок —
   scripts/db/setup.mjs с тем же журналом; в CI — job migrations-pg17
   (чистая PG17). «Тихих» вторых миграторов больше нет.
5. **Storage — реальный:** web получает
   `STORAGE_UPSTREAM_URL=${STORAGE_UPSTREAM_URL:-http://supabase-storage:5000}`
   (сервис `supabase-storage`, внутренний порт 5000); маршрут
   `/storage/v1/*` приложения при заданной переменной работает прозрачным
   прокси в supabase-storage, локальный шим остаётся только для dev без
   стека. Бакеты (media, product-media, avatars, portfolio, cms) создаёт
   миграция `supabase/migrations/0106_storage_buckets.sql`.
6. **Деплой-пайплайн:** staging-deploy.yml использует тот же merged-compose:
   `$COMPOSE pull web supabase-app-migrator` →
   `$COMPOSE run --rm supabase-app-migrator` → `up -d --no-deps web` →
   healthcheck `/api/health` (логика сохранена).
7. **n8n — единственный планировщик автоматизаций в проде** (webhook-события
   `conditera-*`, cron-сценарии; история — audit_log `n8n.*`).
   mini-services/cron-runner остаётся только dev-песочницей и в проде не
   запускается.

## ПОСЛЕДСТВИЯ

Положительные: одна БД и один бэкап-источник; RLS/GoTrue/Storage реально
задействованы; −1 postgres, −1 pgbouncer, −1 мигратор в RAM; схемы не
расходятся (журнал один); хак `pgbouncer=true` в URL исчез.

Опасные/отрицательные:

- **Откат:** git revert этого PR; старый compose лежит в git-истории
  (`git show HEAD~1:docker-compose.yml`). Том `postgres_data_v17`
  физически не удаляется compose-файлом — данные conditera-db восстановимы;
  `docker volume rm` только ПОСЛЕ сверки дампа conditera-db → supabase-db.
- **Перенос данных** (один раз, до включения трафика): pg_dump conditera-db →
  restore в supabase-db (docs/DEPLOY_RUNBOOK.md §PG17, дамп/рестор).
- `.env.production` на хостах обновляет владелец (репо не содержит секретов);
  без `SUPABASE_DATABASE_URL` web не стартует (`:?` — намеренный fail-fast).
- deploy.yml (прод-деплой с ручным approval) ещё упоминает conditera-db/
  migrator — перевести на тот же merged-путь (см. ROADMAP).
- chat-service наследует `DATABASE_URL` из env_file `.env.production` —
  на хосте значение тоже переводится на Supabase (переменная единая).

## ROADMAP (сознательно НЕ в этом PR)

1. **deploy.yml** (production) — перевести pull/run на merged-compose
   (`supabase-app-migrator`), убрать проверку conditera-db.
2. **GoTrue-only auth** — отказ от app-JWT `cd_session`: сессии только
   Supabase Auth (cookie sb-*), удаление двойной сессии в middleware.
3. **chat-server → Supabase Realtime** — замена Socket.IO/redis-adapter в
   chat-service на Realtime-каналы supabase-realtime.
4. **supabase-pooler** — перевести `SUPABASE_DATABASE_URL` с прямого порта
   supabase-db:5432 на Supavisor (transaction/session pool) после проверки
   prepared statements.
