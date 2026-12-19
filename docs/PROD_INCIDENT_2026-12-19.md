# Прод-инцидент 2026-12-19: OAuth, дашборд, деплой — отчёт owner + синхронизация репо

- **Дата**: 2026-12-19 (MSK)
- **Источник**: отчёт owner по прод-фиксам (6 блоков) + внешняя верификация и синхронизация репо агентом
- **Связанные**: `docs/AGENT_RECOMMENDATIONS_SUPABASE_STACK_2026-12-18.md`, `docs/RLS_HARDENING_2026-12-18.md`, коммиты `b0885c30` (fallback регистрации), `ff8bc7cd` (RLS 0109)

## 1. Что случилось и что исправил owner (на проде)

### 1.1 OAuth «Не удалось завершить вход» (критично) — ИСПРАВЛЕНО
- **Яндекс**: в обмене код→токен отсутствовал обязательный `redirect_uri` — добавлен (`src/app/api/auth/oauth/[provider]/callback/route.ts`, `exchangeYandex`).
- **GoTrue Admin 404**: GoTrue v2.164.0 не знает путь `/auth/v1/admin/users` (нужен `/admin/users`); `createUser/generateLink` падали. Решение — fallback: при ошибке `createUser` пользователь создаётся прямой вставкой в `auth.users` через pg.Pool; `generateLink+verifyOtp` non-fatal — вход завершается app-JWT без Supabase-сессии.
- **JWT_SECRET**: в хост-`.env` был placeholder → контейнер auth получал `GOTRUE_JWT_SECRET` ≠ реальному ключу подписи сервисного JWT → 403/404 на всех admin-вызовах. Заменён на реальный, добавлен `VAULT_ENC_KEY`, контейнер пересоздан.
- **OAuth-провайдеры**: переменные были в `.env.production`, но compose резолвит `${VAR:-}` из `.env` (`environment` > `env_file`) → пустые строки → провайдеры не сконфигурированы. Все OAuth-переменные добавлены в `.env`, контейнер пересоздан.

### 1.2 Дашборд `orders: HTTP 400 — column orders.status does not exist` (критично) — ИСПРАВЛЕНО
- В `public.orders` не было колонки `status` (жизненный цикл — в `order_status_history`), а код дашборда/API читал и фильтровал `o.status` (Postgres 42703).
- Fix на проде: `ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS status TEXT` + бэкфилл `PENDING`; код: из выборок убран `status`, в маппинге — константа.
- **В репо**: код чтения `status` сохранён (совместим с новой колонкой) → добавлена миграция **`0110_orders_status_column.sql`** (идемпотентный ALTER + бэкфилл), чтобы свежий `db:setup` воспроизводил прод-контракт. См. §3.

### 1.3 TypeScript блокировал деплой — ИСПРАВЛЕНО (на проде)
- `use-dashboards.ts`: отсутствовали поля типов `delivered_at` (286), `completed_at`/`cancelled_at` (415) — добавлены owner'ом на проде.
- **В репо** файл отличается (дрейф копий) — свой набор ошибок, см. §3.

### 1.4 Регистрация через GoTrue (критично) — ИСПРАВЛЕНО
- Та же причина 404 `/auth/v1/admin/users`. Сработал fallback прямой вставки (b0885c30-подход) — регистрация работает.

### 1.5 VAPID push-ключи — ИСПРАВЛЕНО
- Сгенерированы `VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY/NEXT_PUBLIC_VAPID_PUBLIC_KEY`, добавлены в `.env`, `.env.production`, `docker-compose.yml` (environment), контейнер пересоздан.
- **В репо**: VAPID-тройка добавлена в `docker-compose.yml` (environment web) и `NEXT_PUBLIC_VAPID_PUBLIC_KEY=` в `.env.production.example` (публичный ключ клиент получает и через `GET /api/notifications/vapid-key` — build-arg не требуется).

### 1.6 Структурное правило `.env` (запомнить как runbook)
- В `docker-compose.yml` секция `environment` (`${VAR:-}`) резолвится из **`.env`**, а не из `.env.production`; `environment` приоритетнее `env_file`.
- `docker restart` НЕ перечитывает `.env` — только полное `docker compose up -d` (пересоздание).
- **Правило**: все критические прод-переменные держать в `.env` на хосте; `.env.production` — справочник; после правок — `up -d`, не `restart`.

## 2. Внешняя верификация агента (2026-12-19 13:45 UTC / 16:45 MSK)

| Проверка | Результат |
|---|---|
| /api/health | 200: app ok, **database ok**, n8n ok, auth=unreachable (известная особенность GoTrue) |
| / | 200 (1.37s) |
| /api/products, /api/services, /api/builder/decor-shops, /api/recipes/marketplace | **500** (без изменений) |
| /api/decor/products | 200 |
| /api/catalog/categories | **503** (без изменений) |

→ OAuth/регистрация/дашборд owner'ом починены (защищённые ручки снаружи не проверить), но **P1 каталога не изменился**: 4/5 витринных API 500 + 503. Это подтверждает отдельную природу P1 — **частично применённые миграции**. Owner может выполнять SQL на проде (ALTER orders прошёл) → следующий шаг тот же: сверить `public.schema_migrations` (~113+0109+0110) и доскипать `01-apply-migrations.sh`, затем пересоздать postgrest/kong. План: `AGENT_RECOMMENDATIONS` §3.

## 3. Синхронизация репо (агент, этот коммит)

1. **`supabase/migrations/0110_orders_status_column.sql`** — идемпотентный `ADD COLUMN IF NOT EXISTS status TEXT` + бэкфилл `PENDING` (синхронизация схемы репо с прод-фиксом; закрывает 42703 на свежих `db:setup`).
2. **`src/app/api/auth/login/route.ts`** — 17 ошибок `tsc --noEmit` (строка `user` была `Record<string, unknown>`): введён тип `ProfileRow` (16 полей profiles), касты в phone/email-ветках, конвертации в payload/safeUser (`email: user.email || ""`, `loyaltyLevel: ?? ""`). Поведение не изменено, `bun run typecheck` → 0 ошибок.
3. **`docker-compose.yml`** + **`.env.production.example`** — VAPID-тройка (§1.5).
4. Уже были в репо до инцидента: `redirect_uri` в exchangeYandex (строки 155/196), fallback `createUser` → прямой INSERT в `auth.users` (строки 440/455 callback).

## 4. Остаточные риски и рекомендации

- **P1 каталога** — блокер №1 (см. §2). Не смешивать с окном RLS 0109/0110: сначала миграции каталога, верификация, затем остальное.
- **Дрейф прод-копии**: `use-dashboards.ts` на проде отличается от main (line numbers и правки owner'а не коммитились). Рекомендация: на прод-ПК зафиксировать свои правки коммитом и запушить (или прислать diff) — иначе следующий деплой из main откатит прод-фиксы §1.2/§1.3.
- **VK OAuth**: `VK_SECRET` по-прежнему нужен от id.vk.ru (см. NETWORK doc / .env).
- **GoTrue v2.164**: пути admin — `/admin/users`; вариант на будущее — поправить rewrite в kong.yml (сейчас обходим fallback'ом, это осознанное решение в духе «GoTrue всё больше исключаем»).
- **Ротация push-token** — в силе.
