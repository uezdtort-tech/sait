# Уездный кондитер / Conditera

> Маркетплейс кондитерских изделий от частных кондитеров России.
> Next.js 16 (App Router) + React 19 + TypeScript + **Supabase** (PostgreSQL 17) + Zustand.
> Локальный запуск **без Docker** — встроенный PostgreSQL поднимается командой npm-скрипта.

[![License](https://img.shields.io/badge/license-Proprietary-blue)](#)
[![Node](https://img.shields.io/badge/node-26.14.0_LTS-green)](#)
[![npm](https://img.shields.io/badge/npm-11.21.3-red)](#)
[![Next.js](https://img.shields.io/badge/Next.js-16-black)](#)

> **Важно (v2.0):** Prisma полностью удалена из проекта (использование запрещено ТЗ).
> Вся работа с БД — через `supabase-js` (`src/lib/supabase/admin.ts`, `browser.ts`).
> Файл `src/lib/db.ts` остаётся compatibility-shim: реэкспортирует `supabaseAdmin` как `db`
> для старых импортов. Каталог `prisma/` — legacy, из него используется только `seed.ts`.

---

## 1. Описание проекта

**Уездный кондитер (Conditera)** — маркетплейс кондитерских изделий, соединяющий
покупателей и частных кондитеров: каталог с фильтрами, конструктор тортов,
эскроу-платежи через YooKassa, чат покупатель↔кондитер, программа лояльности,
AR-просмотр тортов и полноценный кабинет кондитера (заказы, финансы, налоги,
склад, CRM, акции).

### Возможности

**Для покупателей**
- Каталог тортов и десертов с фильтрами (город, рейтинг, самовывоз)
- Конструктор тортов (форма, размер, начинка, покрытие, декор)
- Эскроу-платежи через YooKassa (деньги кондитеру после подтверждения получения)
- Два независимых платёжных маршрута: (А) через платформу — эскроу 24 ч, комиссия, выплаты; (Б) прямой банковский перевод кондитеру по его реквизитам — деньги идут мимо платформы
- Заявка на возврат средств с личной страницы заказа (двухступенчатая модель: заявка → решение администратора)
- Групповые заказы и оплата по долям (split-платежи)
- Программа лояльности: баллы за покупки, 4 уровня (Бронза → Платина)
- AR-просмотр тортов (`@google/model-viewer`), PWA + push-уведомления
- Чат с кондитером (Socket.IO) + приватный E2E-канал SimpleX
- AI-инструменты: умный поиск десертов, ИИ-сравнение, «Помочь выбрать» (Ollama / fallback)

**Для кондитеров**
- Дашборд: заказы, каталог, финансы, налоги (НПД/УСН/ОСНО), акции, рецепты
- Вкладка «Платежи»: банковские реквизиты для прямых платежей, выбор принимаемых способов (в рамках разрешённых админом), журнал прямых платежей с подтверждением получения, заявки на выплату из баланса платформы
- CRM-клиенты, маркетинг, склад и инвентарь
- Канал (микро-блог), дегустации, отзывы, команда
- Конструктор цен, оптовые цены
- 2FA (TOTP RFC 6233) при логине и выплатах
- Авто-верификация через DaData (ИНН организаций)

**Для операторов**
- Авточат: FAQ-бот, эскалация на оператора, canned responses
- Дашборд оператора с очередью чатов
- Модерация отзывов, баннеров, страниц CMS

---

## 2. Требования к ПО (актуальные версии, проверены 2026-12-05)

Проект стандартизирован на **Node.js 26 LTS**. Минимальные и целевые версии:

| Компонент | Целевая версия | Проверка | Примечание |
|---|---|---|---|
| **Node.js** | **v26.14.0** (LTS Lithium, 2026-11-30) | `node -v` → `v26.14.0` | минимум 26 (`engines` в package.json) |
| **npm** | **11.21.3** (встроен в Node 26.14.0) | `npm -v` → `11.21.3` | поставляется вместе с Node 26 |
| **Bun** (опционально) | 1.3.14+ | `bun -v` | ускоряет установку зависимостей; npm-скрипты работают и без него |
| **PostgreSQL** | **17** (`supabase/postgres:17.12.0.006` — релиз Supabase от **2026-11-30**) | `npm run db:status` | локально можно без установки — встроенный PG через `npm run db:start` |
| **n8n** | **2.50.7** | `n8n --version` / `/healthz` | автоматизации; опционален, приложение работает и без него |
| **Ollama** | **0.40.21** | `ollama --version` | локальный LLM для AI-фич; опционален (fail-safe fallback) |
| **Supabase CLI** | **3.5.0** | `npx supabase --version` | для работы с миграциями/self-hosted |
| Next.js | 16 (App Router) | `npx next --version` | фреймворк приложения |
| React / TypeScript | 19 / 5 | — | UI и язык |
| Meilisearch | **v1.59.0** | `/health` | полнотекстовый поиск (Docker-топология) |
| Redis | **8.8** (`redis:8-alpine`) | `redis-cli ping` | кэш, сессии, rate-limit (Docker-топология) |
| Caddy | **2.11** (`caddy:2.11.9`) | `caddy version` | reverse-proxy + HTTPS (Docker-топология) |
| PgBouncer | **1.25** | — | пул соединений (Docker-топология) |
| SimpleX smp-server | **v7.1.0** (CLI моста — v7.1.4) | — | E2E-чат PREMIUM (опциональный профиль) |
| Mailpit | **v1.34.1** | `http://localhost:8025` | перехват писем в dev (Docker-топология) |

> Версии в `docker-compose*.yml` запинены точно (без `latest`). Политика major-обновлений
> PostgreSQL — только через проверенный `pg_dump`/`pg_upgrade` (см. комментарии в compose).

### Проверка актуальности ПО перед началом работы

```bash
node -v          # должно напечатать v26.14.0
npm -v           # должно напечатать 11.21.3
n8n --version    # 2.50.7 (если установлен)
supabase --version  # 3.5.0 (если установлен)
ollama --version # 0.40.21 (если установлен)
```

---

## 3. Установка и настройка (Windows / macOS / Linux)

### Шаг 1. Установите Node.js 26 LTS

Скачайте v26.14.0 с https://nodejs.org (или используйте пакетный менеджер ОС).
Проверка: `node -v` → `v26.14.0`, `npm -v` → `11.21.3`.

### Шаг 2. Склонируйте репозиторий и установите зависимости

```bash
git clone <repo-url> && cd sait
npm install            # или: bun install
```

### Шаг 3. Подготовьте переменные окружения

```bash
cp .env.local.example .env.local
# при запуске со своей PostgreSQL укажите:
# DATABASE_URL=postgresql://postgres:<пароль>@localhost:5432/conditera
```

Минимально рабочий `.env.local` создаётся автоматически на шаге 5
(встроенный PostgreSQL + ключи). Секреты не хранятся в Git (`.env*` игнорируется).

### Шаг 4 (опционально). Своя PostgreSQL вместо встроенной

```sql
CREATE DATABASE conditera;
```

### Шаг 5. Поднимите БД и примените миграции + сиды

```bash
# Своя PostgreSQL недоступна? Встроенный dev-PostgreSQL на :54329 (без Docker):
npm run db:start

# Миграции → сиды → демо-юзеры → ключи (.env.local):
npm run db:setup
```

### Шаг 6. Запустите приложение

```bash
npm run dev            # → http://localhost:3000
```

Проверка здоровья: `curl http://localhost:3000/api/health` →
`{"app":"ok","database":"ok","n8n":"...","status":"ok",...}`.

### Шаг 7 (опционально). n8n — автоматизации

```bash
# Вариант А (без Docker): дев-приёмник webhook-событий
node mini-services/n8n-receiver/    # порт 5678

# Вариант Б (Docker, полный n8n): см. раздел «Self-hosted Docker-топология»
```

Приложение полностью работоспособно и без n8n (fail-safe: webhook-события
не блокируют запросы, если приёмник не поднят).

### Шаг 8 (опционально). Ollama — локальный LLM для AI-фич

```bash
# Установка: https://ollama.com/download  (актуальный релиз 0.40.21)
ollama pull llama3.2            # модель по умолчанию (OLLAMA_MODEL)
ollama serve                    # порт 11434
```

В `.env.local`:

```bash
OLLAMA_BASE_URL=http://127.0.0.1:11434   # в docker-сети: http://ollama:11434
OLLAMA_MODEL=llama3.2
```

Провайдер LLM — единая точка `src/lib/llm.ts`: **Ollama → z-ai → fallback**.
Если Ollama не поднята, AI-фичи честно деградируют в fallback-режим
(приложение работает, `fail-safe`). AI-роуты: `/api/ai-assistant/chat`,
`/api/ai/search`, `/api/ai/ask`, `/api/ai/compare`, `/api/ai-cake-finder`.

### Демо-аккаунты

Создаются командой `npm run db:seed` / `db:setup`, пароль у всех `Demo123!`:

```
customer@demo.ru · confectioner@demo.ru · admin@demo.ru · support@demo.ru · decor@demo.ru · animator@demo.ru
```

> ⚠️ Никогда не запускайте `npm run db:seed` / `db:setup` в production —
> сиды создают демонстрационные аккаунты с публично известными паролями.

---

## 4. Архитектура локального рантайма

```text
Windows ── PostgreSQL 17 (локально или встроенный :54329) ── Next.js (npm run dev, :3000) ── браузер
                                                            │
                                                            ├── /api/**        — REST API приложения
                                                            ├── /rest/v1/**    — PostgREST-шим (supabase-js → SQL)
                                                            ├── /storage/v1/** — файловое хранилище (upload/storage)
                                                            └── /api/health    — {app, database, n8n, environment}
Ollama (:11434) ← AI-роуты (fail-safe)      n8n (:5678) ← webhook-события (fail-safe)
```

- **Docker для локальной разработки не требуется.** Прежние docker-compose файлы —
  production/self-hosted деплой-тулинг.
- Данные БД встроенного PostgreSQL лежат в `.pgdata/` (команды: `npm run db:start|stop|status`).
- **Backend:** ~68 групп API-роутов, 18 cron-задач (`src/app/api/cron/`)
- **Migrations:** SQL-файлы `supabase/migrations/0001..0094`, применяются командой `npm run db:setup` (идемпотентно, ledger). Платёжный контур: 0034 (money-path), 0037 (escrow-release RPC), 0039 (refund), 0041 (refund idempotency), 0063 (financial_ledger), 0093 (прямые платежи — маршрут Б), 0094 (dedup RPC выплат)
- **Realtime:** Socket.IO (chat, typing, online, order-tracking) — `mini-services/chat-server`
- **Payments:** YooKassa (mock/real, идемпотентность, IP whitelist, эскроу через cron)
- **Auth:** JWT (jose) + bcrypt + 2FA TOTP + OAuth (Telegram/Google/Yandex/VK)
- **Security:** anti-fraud rate-limiting, CSRF, CSP, security headers
- **Geolocation:** 180+ городов РФ + DaData + Яндекс.Геокодер (fallback-цепочка)
- **DaData (dadata.ru):** адресные подсказки (Suggestions Address API — чекаут, профиль,
  юр.адрес при регистрации юрлица), проверка ИНН самозанятых/ИП/ООО (контрольная сумма
  `src/lib/inn.ts` + ЕГРЮЛ/ЕГРИП через Party API, автозаполнение реквизитов на форме
  регистрации). Прокси-роуты `/api/dadata/address-suggest` и `/api/dadata/party-suggest`
  — ключи `DADATA_API_KEY`/`DADATA_SECRET_KEY` только серверные; бесплатная квота
  10 000 запросов/день защищена TTL-кэшем (10 мин) + rate limit по IP + debounce.
  Самозанятые (НПД) в ЕГРИП отсутствуют — для них checksum ИНН + пояснение в UI.
- **PWA:** manifest, service worker, push-уведомления (VAPID)
- **SimpleX Chat:** гибридная модель (Socket.IO + E2E для премиум-тарифов) — `mini-services/simplex-bridge`
- **Mobile:** Expo React Native — АРХИВИРОВАНО (NOT MAINTAINED), см. `archive/mobile-app/README.md`

---

## 5. Команды

| Команда | Что делает |
|---|---|
| `npm run dev` | dev-сервер Next.js на :3000 |
| `npm run db:start / db:stop / db:status` | встроенный PostgreSQL 17 (:54329), без Docker |
| `npm run db:setup` | проверить PG → миграции → сиды → демо-юзеры → ключи |
| `npm run db:seed` | повторно применить сиды и демо-юзеров |
| `npm run lint / typecheck / test` | качество кода (ESLint / tsc / Vitest) |
| `npm run test:e2e` | Playwright E2E |
| `npm run ops:backup` | бэкап БД (`scripts/ops/`) |
| `npm run build && npm run start` | production-сборка и запуск |

---

## 6. Production / self-hosted

### Self-hosted Docker-топология: Supabase + n8n + Ollama

Целевая прод-топология — всё самохостинг в одной Docker-сети. Версии запинены
(проверены 2026-12-05):

| Сервис | Образ / версия | Порт | Роль |
|---|---|---|---|
| **Supabase** (PostgreSQL 17) | `supabase/postgres:17.12.0.006` (релиз 2026-11-30) | 5432 | основная БД (схема `supabase/migrations`, 0001–0050) |
| **n8n** | `n8nio/n8n:2.50.7` | 5678 | автоматизации и event-bus (`n8n-workflows/`, 9 событий контракта) |
| **Ollama** | `ollama/ollama:0.40.21` | 11434 | локальный LLM для AI-фич |
| **Meilisearch** | `getmeili/meilisearch:v1.59.0` | 7700 | full-text поиск каталога |
| **Redis** | `redis:8-alpine` (8.8) | 6379 | кэш, сессии, rate-limit |
| **PgBouncer** | `pgbouncer/pgbouncer:1.25` | 6432 | пул соединений |
| **Caddy** | `caddy:2.11-alpine` | 80/443 | reverse-proxy + HTTPS |
| **SimpleX smp-server** | `simplexchat/smp-server:v7.1.0` | 5223 | E2E-чат (профиль `simplex`) |
| Next.js (приложение) | сборка из Dockerfile (node:26-alpine) | 3000 | клиент Supabase через PostgREST-шим |

Подключение приложения к этой топологии (`.env.local` / `.env.production`):

```bash
# БД — PostgreSQL из docker-сети Supabase
DATABASE_URL=postgresql://postgres:<пароль>@<host>:5432/conditera
# n8n — настоящий, а не dev-приёмник
N8N_BASE_URL=http://127.0.0.1:5678
N8N_WEBHOOK_BASE_URL=http://127.0.0.1:5678/webhook
# Ollama — локальный LLM
OLLAMA_BASE_URL=http://127.0.0.1:11434   # в docker-сети: http://ollama:11434
OLLAMA_MODEL=llama3.2
```

Импорт workflows в n8n: `n8n-workflows/*.json` (26 файлов, event-bus покрывает все 9
событий: order.created/paid/status_changed/cancelled, refund.created/completed,
chat.message.created, inventory.low, service.booking.created).
Порядок обновления n8n — `docs/N8N_UPGRADE_CHECKLIST.md`.

### Production (Docker, legacy deployment-тулинг)

```bash
cp .env.production.example .env.production
# Сгенерировать секреты:
openssl rand -base64 48  # JWT_SECRET
openssl rand -hex 32    # TFA_ENCRYPTION_KEY
openssl rand -hex 32    # SIMPLEX_BRIDGE_API_KEY

docker-compose up -d
docker-compose ps
docker-compose logs -f web
```

> ⚠️ **Никогда не запускайте `npm run db:seed` / `db:setup` в production** —
> сиды создают демонстрационные аккаунты с публично известными паролями (`Demo123!`).

---

## 7. Структура проекта

```
├── supabase/                  # миграции (0001..0047), compat-сиды, seed-данные витрины
├── src/
│   ├── app/
│   │   ├── api/               # ~68 групп роутов: auth, orders, payment, chat,
│   │   │                      #   cron (18 задач), simplex, admin, ai, ...
│   │   ├── rest/v1/           # PostgREST-шим (supabase-js → SQL) — локальный рантайм
│   │   ├── storage/v1/        # файловое хранилище — локальный рантайм
│   │   └── ...                # страницы маркетплейса
│   ├── components/
│   │   ├── dashboard/         # дашборд кондитера
│   │   ├── marketplace/       # карточки, фильтры, карты
│   │   └── ui/                # shadcn/ui
│   └── lib/
│       ├── supabase/          # admin.ts, browser.ts, auth.ts — доступ к БД (v2.0)
│       ├── auth.ts            # JWT + bcrypt + 2FA temp token
│       ├── totp.ts            # RFC 6233 (нативный crypto)
│       ├── llm.ts             # провайдер LLM: Ollama → z-ai → fallback
│       ├── yookassa.ts        # платежи + эскроу
│       ├── anti-fraud.ts      # rate limiting (SHA-256 IP)
│       ├── csrf.ts            # double-submit cookie
│       └── geocoder.ts        # 180+ городов + DaData + Yandex
├── mini-services/
│   ├── chat-server/           # Socket.IO (порт 3030)
│   ├── n8n-receiver/          # приёмник webhook-событий (:5678, dev-эмуляция n8n)
│   └── simplex-bridge/        # SimpleX bot-мост
├── n8n-workflows/             # 25 workflow JSON + 26-conditera-event-bus (9/9 событий)
├── archive/
│   └── mobile-app/            # Expo React Native — АРХИВИРОВАНО (NOT MAINTAINED, ZV31-015)
├── scripts/                   # db/setup.mjs (db:setup), db/runtime.mjs (embedded PG 17),
│                              #   verify/pg-version-gate.mjs (гард единой PG-версии)
├── docs/                      # AUTH, DATABASE, ROLE_MATRIX, API_AUTH_MATRIX, N8N_*...
├── docker-compose*.yml        # production/self-hosted деплой-тулинг (локальному запуску не нужен)
└── Caddyfile                  # reverse-proxy (deploy)
```

---

## 8. Безопасность

- **2FA при логине:** `/api/auth/login` возвращает `tfaRequired` + `tfaTempToken`; `/api/auth/2fa/login-verify` проверяет TOTP или backup-код
- **Socket.IO JWT auth:** проверка access-token из `handshake.auth.token` (jose)
- **Критичные секреты без fallback:** JWT_SECRET, TFA_ENCRYPTION_KEY, CRON_SECRET — приложение падает в production, если не заданы
- **CSRF:** double-submit cookie pattern (`src/lib/csrf.ts`)
- **CSP + security headers:** src/proxy.ts (middleware в Next 16) + next.config.ts + Caddyfile
- **Anti-fraud:** rate limiting по IP (SHA-256 хэш с солью, 152-ФЗ)
- **YooKassa IP whitelist:** проверка только в production
- **Эскроу через cron** (не setTimeout): переживает рестарты
- **Демо-аккаунты** создаёт только seed — не запускать в production (см. выше)

---

## 9. Тестирование

```bash
npm run test          # Vitest
npm run test:e2e      # Playwright
npm run typecheck     # tsc --noEmit
npm run lint          # ESLint
```

---

## 10. Обновление существующей установки

Получили новый архив/коммит проекта? Пошаговая инструкция сохранения ваших
настроек, бэкапов и загруженных файлов — в [UPDATE.md](UPDATE.md)
(скрипт `bash scripts/update-from-archive.sh <архив> --dry-run`).

---

## 11. Документация

- [docs/AUTH.md](docs/AUTH.md) — аутентификация и роли
- [docs/DATABASE.md](docs/DATABASE.md) — схема БД и миграции
- [docs/DOCKER_DEPLOY.md](docs/DOCKER_DEPLOY.md) — деплой через Docker
- [docs/N8N_AUTOMATION.md](docs/N8N_AUTOMATION.md) — автоматизации n8n (пин 2.50.7)
- [docs/N8N_UPGRADE_CHECKLIST.md](docs/N8N_UPGRADE_CHECKLIST.md) — порядок обновления n8n
- [docs/ROLE_MATRIX.md](docs/ROLE_MATRIX.md) — матрица ролей и доступа
- [docs/API_AUTH_MATRIX.md](docs/API_AUTH_MATRIX.md) — защита API-эндпоинтов
- [docs/AI_CHAT_ASSISTANT.md](docs/AI_CHAT_ASSISTANT.md) — AI-чат и LLM-провайдеры

## 12. Статус (v2.0, предрелиз)

Локальный рантайм без Docker проверен end-to-end: `npm install && npm run db:setup && npm run dev`,
регистрация/вход/выход, каталог + карточка товара (deep link), конструктор, корзина →
заказ → оплата (webhook, идемпотентность, эскроу, бонусы), возврат (идемпотентность),
чат покупатель↔кондитер + поддержка (персистентность, unread, идемпотентность),
склад кондитера (движения, списание, inventory.low), декор/услуги из БД,
n8n event bus (9/9 событий) + health-check `{app, database, n8n}`.

Известные ограничения перед публичным production-релизом:
- E2E-сьют (Playwright) не расширен под новый локальный стек; критичные пути проверены вручную/HTTP-пробами
- Локализация: только русский язык
- Dual-lockfile: `bun.lock` + `package-lock.json` (см. issues)

## 13. Лицензирование

- **Код маркетплейса:** Proprietary (закрытый)
- **SimpleX Chat (используется как есть):** AGPLv3 — не затрагивает backend маркетплейса
- **Next.js, React и прочие MIT/Apache-библиотеки:** их собственные лицензии
