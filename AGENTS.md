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

1. Ничего не делать с production (conditera.ru, 185.218.111.176) — прод
   обслуживает владелец. Агент работает только с локальной копией.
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

## 8. Production (справочно — НЕ для агента)

Развёртывание прод-контура: `docker-compose.yml` (+ `docker-compose.supabase.yml`),
reverse-proxy `Caddyfile`, CI `.github/workflows/deploy.yml`. Канонический хост —
conditera.ru (www → 301 на apex). Регламент cutover и диагностика хоста:
`docs/PROD_CUTOVER_RUNBOOK_2026-12-13.md`. Любые действия на проде — только
владельцем; агент ограничивается пушем в `main` (CI поднимает образы).

<!-- END:conditera-agent-guide -->
