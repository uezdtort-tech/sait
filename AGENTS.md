<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

---

<!-- BEGIN:conditera-agent-guide -->

# CONDITERA — инструкция для AI-агента (установка, запуск, обновление)

Адресат: агент (PI и совместимые), управляющий ЛОКАЛЬНОЙ копией проекта.
Проект: маркетплейс кондитерских изделий «Уездный кондитер» (CONDITERA).
Next.js 16 App Router + TypeScript 5 + Tailwind 4/shadcn/ui + Supabase-стек
(Postgres) + pg.Pool shim + чат-сервер socket.io + опциональный Meilisearch.

## 0. Железные правила (читать до любых действий)

1. Действия с production (conditera.ru, 185.218.111.176) — ТОЛЬКО по явной
   инструкции владельца и только с прод-хоста, по разделу 8. Без такой
   инструкции агент ограничивается локальной копией и пушем в main.
2. Секреты: не печатать значения `.env*`, не коммитить их, токены git
   передавать только в одноразовом URL и не сохранять в файлах.
3. Схему БД менять ТОЛЬКО миграциями в `supabase/migrations/NNNN_*.sql`
   (применяются идемпотентным `db:setup`). Ручной SQL в живой БД запрещён.
4. Журналы/логи агента — только append.
5. Убивать процессы только по точным шаблонам (`pkill -f "next dev"`,
   чат-сервер по имени), ничего больше.
6. После КАЖДОГО обслуживающего действия — перепроверка health (раздел 5).
7. Долгоживущие процессы стартовать отсоединённо:
   `setsid nohup <cmd> > <log> 2>&1 < /dev/null &` — иначе процесс умрёт
   вместе с shell-сессией агента.

## 1. Карта стека и портов

| Компонент | Порт | Как поднимается |
|---|---|---|
| Next.js dev | 3000 | `bun run dev` (скрипт `dev:local` идентичен) |
| Embedded PostgreSQL | 54329 | `bun run db:start` (scripts/db/runtime.mjs) |
| Чат-сервер (socket.io) | 3030 | `cd mini-services/chat-server && bun --hot index.ts` |
| Meilisearch | 7700 | ОПЦИОНАЛЕН: без `MEILI_MASTER_KEY` поиск работает на Postgres-движке (`src/lib/search-fallback.ts`) |

Файлы: миграции `supabase/migrations/` (115+), скрипты БД `scripts/db/`,
заготовка env `.env.local.example`, мини-сервисы `mini-services/`.

## 2. Установка с нуля

Требования: Node.js >= 26, bun, git.

```bash
git clone https://github.com/uezdtort-tech/sait.git && cd sait
bun install
bun run db:start                       # поднимает embedded PG на 54329
bun run db:setup                       # генерирует .env.local (JWT/ключи Supabase),
                                       # применяет ВСЕ миграции идемпотентно
SEED_MODE=demo bun run db:seed         # демо-данные: 6 ролей, витрина товаров
bun run dev                            # Next.js на :3000 (в фоне, см. §0.7)
cd mini-services/chat-server && bun --hot index.ts &   # чат на :3030
```

Если `DATABASE_URL` в окружении подменён плейсхолдером `file:...`
(особенность некоторых песочниц) — это НЕ ошибка: `src/lib/postgrest/pool.ts`
сам подставит `postgresql://postgres@127.0.0.1:54329/conditera`.

## 3. Демо-доступы (после `SEED_MODE=demo`)

Пароль всех демо-аккаунтов: `Demo123!`. Вход по email ИЛИ по телефону.

- `customer@demo.ru` — покупатель
- `confectioner@demo.ru` — кондитер (кабинет с товарами/заказами)
- `admin@demo.ru` — администратор
- `support@demo.ru` — поддержка
- `decor@demo.ru` — поставщик (декор)
- `animator@demo.ru` — аниматор-агентство

Восстановление пароля в dev без SMTP показывает отладочную ссылку сброса
прямо в UI — это штатное поведение, а не баг.

## 4. Проверка живости (один обход)

```bash
curl -s --max-time 5 http://127.0.0.1:3000/api/health   # status=ok, database=ok
curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/   # 200
curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3030/health  # 200
bun run db:status                                        # PostgreSQL: RUNNING
tail -60 dev.log | grep -cE 'Error|FATAL'                # базовая линия ошибок
```

ВАЖНО: `auth=unreachable` в health — НОРМА dev-стенда (локальная заглушка
GoTrue; аутентификация работает через собственные API-роуты). Это не сбой и
не требует лечения. `n8n=unavailable` в dev — тоже норма.

## 5. Самолечение (только на месте, без деструктива)

| Симптом | Действие |
|---|---|
| `db:status` не RUNNING | `bun run db:start`, подождать до 30с, перепроверить health |
| health: database=unavailable | лечится как строка выше; схему НЕ применять руками — при пустом кластере пометить «требуется db:setup» |
| :3000 не отвечает, процесса нет | `setsid nohup bun run dev >> dev.log 2>&1 < /dev/null &`, опрос health до 120с |
| :3000 не отвечает, процесс ЕСТЬ | подождать 60с (компиляция); затем `pkill -f "next dev"` и рестарт как выше |
| :3030 не отвечает | `cd mini-services/chat-server && setsid nohup bun --hot index.ts >> ../../.zscripts/chat-server.log 2>&1 < /dev/null &`, проверить /health до 30с |
| «JWT_SECRET is not set» в логе | не задан .env.local → `bun run db:setup` (перегенерирует env идемпотентно) |
| пустой каталог (0 товаров в поиске) | база без сидов → `SEED_MODE=demo bun run db:seed` |

Не поднимать второй экземпляр, если процесс уже жив. Дубли искоренять:
`pgrep -f "next dev"` перед стартом.

## 6. Обновление существующей копии

```bash
git pull --ff-only origin main
bun install                             # если менялся package.json/bun.lock
bun run db:start                        # если PG был остановлен
bun run db:setup                        # применит НОВЫЕ миграции (идемпотентно)
bun run lint                            # 0 ошибок — обязательное условие
# рестарт dev: pkill -f "next dev" → старт как в §5
```

Правила:
- `--ff-only`: при расхождении истории не делать force-merge молча —
  сообщить владельцу.
- Новые миграции применяет ТОЛЬКО `db:setup`. Если миграция требует
  ручного шага — остановиться и доложить.
- После обновления прогнать §4 и, если затронут UI, — короткий браузерный
  обход золотого пути (вход демо-аккаунтом, поиск, карточка товара).

## 7. Повседневная работа с кодом (для агента-разработчика)

- Качество: `bun run lint` (0 ошибок) и `bun run typecheck` перед коммитом.
  Тесты: `bun run test` (vitest), быстрые регресс-чеки: `bun run check:quick`.
- Коммиты: conventional-стиль (`fix(auth): ...`, `feat(search): ...`), тело
  сообщения — что/почему + как верифицировано.
- Коммит правок Next.js-блоков AGENTS.md (BEGIN/END nextjs-agent-rules) —
  нормален: их пересоздаёт `next dev`.
- Поиск товаров: движок выбора — `MEILI_MASTER_KEY`; без него Postgres
  (`src/lib/search-fallback.ts`). Не возвращать молча пустые hits при
  инфраструктурном сбое — только 503/флаг degraded (см. `/api/search`).
- API-роуты в `src/app/api/**` — обычные Route Handlers; серверный SDK
  (z-ai-web-dev-sdk, supabaseAdmin) — только на сервере, не в клиенте.

## 8. Production-развёртывание (conditera.ru — целевой контур)

Целевой контур — ПОЛНЫЙ прод-стек, а не упрощённый dev-набор.

### 8.0 Топология

- Домен: `conditera.ru` → `185.218.111.176` (DNS у регистратора выполнен).
  Caddy: авто-HTTPS, `www` → 301 на apex (канонический хост — обязательное
  условие корректного OAuth/state-cookie).
- Основной compose `docker-compose.yml`: web, redis, meilisearch, chat,
  n8n, caddy (+ опциональные профили `simplex`/`mail`: smp, simplex-bridge,
  mailu).
- Overlay `docker-compose.supabase.yml` — полный Supabase-стек (9+): db
  (PG 17), kong, gotrue (auth), postgrest, realtime, storage, imgproxy,
  postgres-meta, supabase-app-migrator (применяет миграции).
- Управляющая команда (канон из runbook):
  `COMPOSE="docker compose -f docker-compose.yml -f docker-compose.supabase.yml"`
- Регламент cutover/диагностика хоста: `docs/PROD_CUTOVER_RUNBOOK_2026-12-13.md`.

### 8.1 Подготовка окружения

1. `.env.production` из `.env.production.example`: заполнить блоки
   USER-MUST-FILL (домены, YooKassa live-ключи, SMTP, DaData, Telegram,
   OAuth-провайдеры).
2. Секреты Supabase: `scripts/gen-prod-secrets.sh` (JWT secret, service_role,
   anon и пр.) → в env.
3. `MEILI_MASTER_KEY` в проде ОБЯЗАТЕЛЕН: без него поиск обслуживается
   Postgres-fallback'ом (это штатный каскад, но первичный движок — Meili).
4. В проде `NEXT_PUBLIC_SUPABASE_URL` → публичный Kong-эндпоинт, GoTrue
   обязателен: health `auth=ok`; configured+unreachable при
   NODE_ENV=production — критическая деградация (production-gate в /api/health).
5. ОБЯЗАТЕЛЬНЫЕ переменные до первого старта (прод-инцидент 2026-12-16,
   отчёт владельца — без них падают почта/чат/OAuth-админка):
   - `SMTP_USER` + `SMTP_PASSWORD` — почта не отправляется без них
     (health: `smtp.configured=false`);
   - `JWT_SECRET` (+ `AUTH_SECRET` при желании, алиас — чат-сервер :3030
     падает «КРИТИЧНО: JWT_SECRET/AUTH_SECRET не задан» без обоих);
   - `SUPABASE_INTERNAL_URL=http://conditera-supabase-kong:8000` — ТОЛЬКО
     Kong, НЕ PostgREST (`sait-supabase-rest-1:3000` не обрабатывает
     `/auth/v1/*`: auth.admin.createUser → 404, OAuth «неверный state»).
     Соответствие Caddyfile ↔ compose: `/api/auth/v1/*` →
     `conditera-supabase-auth:9999` (GoTrue напрямую), `/api/rest|realtime|
     storage/v1/*` → `conditera-supabase-kong:8000`.
6. БД/пароли (2.4 отчёта): `POSTGRES_PASSWORD` обязан совпадать с паролем,
   заданным при initdb volume `supabase_db_data`. ВРЕМЕННО на проде в
   pg_hba.conf стоит `trust` вместо `scram-sha-256` (иначе GoTrue/Realtime/
   Pooler/мигратор не коннектятся — пароли volume и env разошлись) —
   ЗАДАЧА ВЛАДЕЛЬЦУ: синхронизировать пароль и вернуть `scram-sha-256`
   (trust на все TCP — известный риск безопасности).
7. Аналитика Logflare: в репозитории `gcloud.json` — плейсхолдер `{}`,
   смонтирован в контейнер; при подключении реального GCP — заменить
   содержимое (секрет, не коммитить). `DB_DATABASE_URL` — только `postgres://`.

### 8.2 AI-провайдер (по выбору владельца)

- Канонический путь AI-агента: `src/lib/ai-config.ts`,
  `AI_PROVIDER_ORDER=ollama,zai` (допустимы только значения ollama/zai).
- **Ollama** (self-hosted, рекомендован для прода): `OLLAMA_BASE_URL=http://ollama:11434`
  (имя сервиса в docker-сети или внешний хост), `OLLAMA_MODEL=<модель>`,
  `OLLAMA_TIMEOUT_MS=30000`. OLLAMA_BASE_URL не задан → провайдер пропускается.
- **LM Studio** / другой OpenAI-совместимый сервер — через базовый LLM-блок:
  `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_BASE=http://<host>:1234/v1` (LM Studio
  по умолчанию) или `http://llm:11434/v1` (Ollama), `LLM_API_KEY` при наличии.
- Платформенный резерв: `AI_ZAI_MODEL=glm-4` (z-ai-web-dev-sdk, только серверно).
- n8n поднимается основным compose; `N8N_AI_WEBHOOK_URL=https://n8n.conditera.ru`.

### 8.3 Первый запуск

1. env + secrets на прод-хосте (§8.1).
2. `$COMPOSE up -d` — supabase-app-migrator применит все миграции автоматически.
3. Проверки: `https://conditera.ru/api/health` → status=ok, database=ok,
   auth=ok; `/api/search/health` → engines meilisearch=ok; чат `/health`.
4. Дымовой прогон: вход (email/OAuth), каталог, поиск, карточка товара, чат.

### 8.4 Обновление прода

1. `git pull --ff-only origin main`.
2. `$COMPOSE build web && $COMPOSE up -d web`; при изменении compose-файлов
   или Supabase-оверлея — полный `$COMPOSE up -d`.
3. Менялась схема — `$COMPOSE up supabase-app-migrator` (идемпотентные
   миграции из supabase/migrations).
4. Health-проверки §8.3; при деградации — откат на предыдущий образ/тег и
   доклад владельцу. Ночные watch-обходы (02:00/05:00 +08) следят за живостью.

<!-- END:conditera-agent-guide -->
