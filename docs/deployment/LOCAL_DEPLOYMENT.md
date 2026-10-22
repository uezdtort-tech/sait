# LOCAL DEPLOYMENT — запуск Conditera на ПК владельца

> Обновлено: 2026-10-22 · проверено на `release-candidate/gate-20`
> (production build ✓, smoke 9/9 ✓, backup→restore→verify ✓)
> Сопутствующие: [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md) ·
> [BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md) · [SMOKE_TESTS.md](SMOKE_TESTS.md)

## 0. Два режима запуска

| Режим | Для чего | Что поднимается |
|---|---|---|
| **A. Dev (shim)** | разработка, приёмка сценариев | embedded PG :54329 + `next dev` :3000 + chat :3030 + receiver :5678 |
| **B. Production-like (Docker)** | ограниченный запуск, реальный приём заказов | существующий `docker-compose.yml`: web + migrator + db + pgbouncer + redis + meilisearch + chat + n8n + caddy |

Режим A использует встроенный Supabase-шим приложения (PostgREST/GoTrue/Storage
на собственном рантайме поверх embedded PG). Режим B — те же SQL-миграции на
отдельном PostgreSQL 18 в Docker. Supabase-стек полного состава
(`docker-compose.supabase.yml`: kong/gotrue/postgrest/realtime/storage) —
опциональная конфигурация для E2E_FULL_STACK; для локального запуска магазина
не обязателен.

## 1. Режим A — локальная разработка (проверенные команды)

Требования: Node.js 20+, Bun, Linux/macOS. Из корня репозитория:

```bash
bun install                                   # зависимости (+ mini-services имеют свои package.json — см. ниже)
(cd mini-services/chat-server && bun install) # socket.io/jose ставятся отдельно
(cd mini-services/n8n-receiver && bun install)

node scripts/db/setup.mjs                     # embedded PG :54329, 64 миграции, демо-данные, .env.local
node scripts/lib/dev-process-manager.mjs ensure-next --port 3000   # next dev
set -a && source .env.local && set +a                              # env для менеджера
node scripts/lib/dev-process-manager.mjs ensure-chat --port 3030   # chat :3030
node mini-services/n8n-receiver/index.ts &    # опционально: dev-приёмник n8n :5678

node scripts/deployment/smoke-local.mjs       # SMOKE: 9/9 = развернулось
```

Остановка: `Ctrl-C` / `kill` процессов; PG — `node scripts/db/runtime.mjs stop`.
Демо-доступы: `customer@demo.ru` / `confectioner@demo.ru` / `admin@demo.ru` …
пароль `Demo123!` (только локально; см. SMOKE_TESTS.md §3 для смены).

## 2. Режим B — production-like Docker (существующий стек, ничего не пересоздаётся)

Существующая топология (`docker-compose.yml`, имена контейнеров `conditera-*`):

| Сервис | Контейнер | Публикация |
|---|---|---|
| web (Next standalone) | conditera-web | **только 127.0.0.1:3000** |
| db (postgres:18) | conditera-db | без публикации наружу |
| pgbouncer / redis / meilisearch | … | внутренняя сеть |
| chat (Socket.IO) | conditera-chat | за caddy |
| n8n | conditera-n8n | за caddy (basic-auth) |
| caddy | conditera-caddy | 80/443 — владелец настраивает |
| simplex/mailu | profiles `simplex`,`mail`,`full` | по умолчанию выключены |

### Шаги (на ПК владельца)

```bash
git checkout release-candidate/gate-20        # рабочий коммит см. в финальном отчёте
cp .env.production.example .env.production
# заполнить ОБЯЗАТЕЛЬНЫЕ (см. ENVIRONMENT_VARIABLES.md §2):
#   POSTGRES_PASSWORD, JWT_SECRET, JWT_REFRESH_SECRET, CRON_SECRET, BOT_SECRET,
#   N8N_WEBHOOK_SECRET, N8N_ADMIN_PASSWORD, TFA_ENCRYPTION_KEY, IP_HASH_SALT,
#   MEILI_MASTER_KEY, NEXT_PUBLIC_SUPABASE_URL/ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
# опциональные: OLLAMA_BASE_URL=http://host.docker.internal:11434, SMTP_*, TELEGRAM_*

docker compose build web                      # multi-stage Dockerfile, target runner (standalone)
docker compose up -d db pgbouncer redis meilisearch
docker compose up migrator                    # одноразово применит supabase/migrations/*.sql (ledger schema_migrations, fail-fast)
docker compose up -d web chat n8n caddy

curl -s http://127.0.0.1:3000/api/health      # {"status":"ok"}
node scripts/deployment/smoke-local.mjs --base http://127.0.0.1:3000
```

Миграции идемпотентны (журнал `schema_migrations`, каждая — в отдельной
транзакции с ON_ERROR_STOP). Повторный `docker compose up migrator` применит
только новые файлы. **Ни одна команда не пересоздаёт существующие контейнеры
или данные**: `up -d` добавляет/обновляет только указанные сервисы; данные db
живут в volume (см. `docker-compose.yml`).

### Что НЕ публиковать в интернет (прямо)

PostgreSQL (:5432), Supabase Studio/Kong (:8000/…), n8n Editor (:5678),
Ollama (:11434), Meilisearch (:7700), Redis (:6379), embedded PG dev (:54329).
Наружу — только caddy (80/443) → web/chat/n8n по маршрутам. В compose db/pgbouncer/redis/meili
порты не публикуются либо привязаны к 127.0.0.1 — сохранить так.

## 3. Проверка здоровья и остановка

```bash
curl -s http://127.0.0.1:3000/api/health | head -c 200     # статус приложения+БД
docker compose ps                                          # состояния контейнеров
docker compose logs -f web --tail 100                      # логи приложения
docker compose stop                                        # остановка стека (данные сохраняются)
docker compose start                                       # запуск обратно
```

Chat-контейнер: `docker exec conditera-chat …` не требуется — health через
`docker compose ps` и gateway `/api/health`.

## 4. Обновление версии

```bash
git pull                                   # или переключение коммита
docker compose build web
docker compose up migrator                 # новые миграции (идемпотентно)
node scripts/db/backup-pg.mjs …            # БЭКАП ПЕРЕД обновлением (см. BACKUP_AND_RESTORE.md)
docker compose up -d web
node scripts/deployment/smoke-local.mjs
```

Порядок «бэкап → migrator → web» обязателен: миграции необратимы
(fail-fast без авто-отката схемы).

## 5. Известные ограничения локальной среды

- Режим A (embedded PG) — dev-качество: не для приёма реальных заказов.
- Боевые платежи YooKassa в этой документации не включаются (см. §6 SMOKE_TESTS.md):
  без `YOOKASSA_*` ключей checkout честно отвечает 503 «платёж недоступен» —
  заказы создать можно, оплатить — нет.
- n8n — автоматизация/уведомления; НЕ источник истины для финансов
  (деньги меняют только серверные RPC БД, n8n-путь в деньги недостижим).
- Ollama опциональна: недоступность → rule-based fallback, магазин работает.
