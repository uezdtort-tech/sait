# Технический аудит проекта «Уездный кондитер» — 2026-12-18

> Документ подготовлен по отчёту владельца (полный обход ролевых сценариев +
> аудит архитектуры/безопасности). Разделы 1–9 — дословно по отчёту;
> раздел 10 — верификация агентом (cron-наблюдение) на дату составления.

## 1. Архитектура проекта

| Компонент | Технология | Описание |
|---|---|---|
| Фреймворк | Next.js 16, React 19, App Router, TypeScript | output: "standalone" для Docker |
| Стилизация | Tailwind CSS v4, shadcn/ui (components.json) | |
| БД | PostgreSQL 17 (Supabase Runtime), PgBouncer/Supavisor | 265 таблиц, 113 миграций (mark_*.sql) |
| Auth | Supabase GoTrue + кастомные HS256 JWT (cd_session, cd_refresh) | Двойная система: Supabase cookies + app-JWT |
| API | Next.js Route Handlers + кастомный PostgREST-шим (`/rest/v1/[...path]`) | supabase-js ходит на свой шим |
| Поиск | Meilisearch | |
| Очереди/воркеры | n8n, Redis | |
| Reverse proxy | Caddy | Web bindings только на 127.0.0.1:3000 |
| Платежи | YooKassa | Webhook без CSRF |
| Мессенджеры | Telegram Bot, SimpleX bridge | |
| Тестирование | Vitest + Playwright (e2e) | |

## 2. Безопасность — сильные стороны

### Fail-closed секреты

- `src/lib/auth.ts` — отсутствие JWT_SECRET/JWT_REFRESH_SECRET в production →
  процесс отказывается стартовать (throw при загрузке модуля). Исключение —
  только фаза сборки (NEXT_PHASE).
- `src/lib/supabase/server.ts` — отсутствие NEXT_PUBLIC_SUPABASE_ANON_KEY в
  prod runtime → отказ запуска.
- `src/lib/supabase/admin.ts` — отсутствие SUPABASE_SERVICE_ROLE_KEY в prod →
  отказ запуска.

### CSRF-защита (double-submit cookie)

- `src/proxy.ts` — middleware с `crypto.timingSafeEqual` (Edge-safe, без
  node:crypto).
- Токен в httpOnly+SameSite=Lax cookie `csrf_token` + header `x-csrf-token`.
- `CSRF_EXEMPT_PATHS` — вебхуки (YooKassa, n8n, Telegram, cron) строго
  перечислены.
- `CSRF_EXEMPT_EXACT_GET` — только `/api/search` для GET/HEAD.

### Rate limiting + Anti-fraud

- `src/lib/rate-limit.ts` — sliding window на Redis (prod) / in-memory (dev).
- `src/lib/anti-fraud.ts` — лимиты: регистрация 3/час + 10/сутки, вход 20/час,
  заказ 5/час + 20/сутки, отзывы 10/час.
- IP хранится как SHA-256 хеш с солью (GDPR / 152-ФЗ).

### Ролевой контроль загрузок (ZV33-8d FIX B)

- `src/lib/upload-role-guard.ts` — `/api/services/upload` только для
  CONFECTIONER/ADMIN/SUPER_ADMIN; `/api/upload` + CUSTOMER (фото отзывов,
  тикеты).
- Гвард в middleware (`src/proxy.ts`), роуты не трогаются (red-line).

### Заголовки безопасности

- CSP: `default-src 'self'`, `frame-ancestors 'self'` (prod), `*` (dev),
  `object-src 'none'`, `base-uri 'self'`.
- Cache-Control: `no-store` для auth/payment/profile/admin.
- ISR revalidate = 60 — защита от замораживания SPA-оболочки CDN на год.

## 3. Аутентификация и авторизация

### Двойной auth-контракт

1. Supabase GoTrue — `sb-access-token`/`sb-refresh-token` cookies
   (SupabaseAuthSync, `/auth/callback`).
2. Кастомный app-JWT (HS256) — `cd_session` (7d) + `cd_refresh` (30d),
   выпускаются `/api/auth/login`, `/api/auth/register`,
   `/api/auth/2fa/login-verify`.

### Проблемы в auth

- Двойная синхронизация сессии была исправлена (аудит 2026-12-12):
  SupabaseAuthSync — единственный инстанс, StoreHydrator не дублирует.
- Fallback регистрации (`/api/auth/register` шаг 7): при недоступности GoTrue —
  прямая вставка в `auth.users` через pg-пул. Работает во всех окружениях,
  включая production. Это осознанное решение, но требует тщательного
  мониторинга целостности двух источников (Supabase Auth + профили в PG).
- 2FA GATE в `/api/auth/login`: при `tfa_enabled` токены не выдаются,
  возвращается `tfaRequired` + временный токен (5 мин).

### Middleware защита

Защищённые пути: `/dashboard`, `/api/profile`, `/api/orders`. Редирект на
`/login` если нет пользователя, нет Bearer-токена и нет `cd_session` cookie.

## 4. API-маршруты (основные)

| Домен | Пути | Особенности |
|---|---|---|
| Auth | `/api/auth/{login,register,2fa,refresh,session,logout,oauth,forgot-password,reset-password}` | Anti-fraud, 2FA, consent-проверки |
| Cart | `/api/cart` | Серверная корзина, фильтрация по user_id из сессии, идемпотентный upsert |
| Checkout | `/api/checkout` | Валидация промокодов, бонусы, delivery расчёт серверный, идемпотентность 15 мин |
| Orders | `/api/orders` | Список/создание, anti-fraud 5/час, DaData проверка юрлиц, chat-комната заказа |
| Upload | `/api/upload`, `/api/services/upload` | Ролевой гвард в middleware |
| Payments | `/api/payment/webhook` | YooKassa webhook (CSRF exempt) |
| REST shim | `/rest/v1/[...path]` | PostgREST-совместимый шим над локальным PG |

## 5. Бизнес-логика — ключевые модули

- `src/lib/cart-merge.ts` — слияние гостевой/авторизованной корзины (UNION по
  контент-ключу, MAX(quantity))
- `src/lib/cake-builder-pricing.ts` — расчёт цены конструктора тортов
- `src/lib/finance.ts` — единая формула расчёта доставки (серверная истина)
- `src/lib/promo-codes.ts` — валидация и применение промокодов
- `src/lib/negotiation-binding.ts` — фиксация цены индивидуального предложения
- `src/lib/confectioner-tariff.ts` — снапшот тарифа кондитера
- `src/lib/ops/acceptance.ts` — capacity/inventory/deadline gate (P0.5 §29)
- `src/lib/builder-fillings-server.ts` — валидация кастомной конфигурации торта

## 6. Инфраструктура

### Docker Compose

- web (Next.js) — порт 127.0.0.1:3000 только localhost (внешний доступ через
  Caddy)
- caddy — reverse proxy, SSL termination
- db / pgbouncer / redis / meilisearch / n8n / chat-service / smtp-sink /
  simplex-bridge
- 7 контейнеров conditera-* healthy (после починки 2026-12-13)

### Известная проблема с внешним доступом

> Из roadmap: Внешний доступ https://conditera.ru таймаутит — публичный IP
> хоста изменился (egress 144.31.4.41), DNS всё ещё указывает на
> 185.218.111.176. TCP «соединяется» за 0.01s (hairpin NAT), но TLS висит.
> Требуется обновить A-запись DNS.

## 7. Тестирование

### Unit-тесты (Vitest)

Расположены рядом с исходниками (`*.test.ts`). Покрывают:

- Auth: auth.expiry.test.ts, auth-request.test.ts, csrf.test.ts
- Anti-fraud: anti-fraud.test.ts, anti-fraud.concurrency.test.ts
- Cart: cart-merge.test.ts, cart-sync-adoption.test.ts
- Checkout: checkout-idempotency.test.ts
- Finance: finance.test.ts, payout-math.test.ts
- Promo: promo-codes.test.ts
- Roles: role-guards.test.ts, confectioner-gate.test.ts,
  upload-role-guard.test.ts
- Red-line: redline-paths.test.ts — drift guard для upload-маршрутов

### E2E-тесты (Playwright)

`tests/e2e/`: auth-flow.spec.ts, oauth-providers.spec.ts,
integration-auth-flow.spec.ts, full-flow.spec.ts, smoke.spec.ts,
payment-webhook-idempotency.spec.ts, cake-project-submission.spec.ts

## 8. Критические замечания и рекомендации

### Высокий приоритет

1. **DNS / внешний доступ** — https://conditera.ru недоступен из-за
   несовпадения DNS A-записи и реального IP хоста. Требуется обновить DNS или
   проверить с внешней стороны.
2. **Fallback регистрации в auth.users через pg-пул** — работает в production.
   Риск расхождения между Supabase Auth и таблицей profiles. Рекомендуется
   добавить периодическую сверку (reconciliation job) и мониторинг.
3. **Переменные окружения в Docker build** — история бага 2026-12-13:
   `$$NEXT_PUBLIC_*` в compose экранировалось в буквальную строку. Убедиться,
   что в `.env.production` реальные значения, не заглушки.

### Средний приоритет

4. Двойная система токенов (Supabase cookies + app-JWT cd_session) —
   увеличивает площадь атаки и сложность отладки. Задокументировать
   канонический источник сессии; рассмотреть миграцию на один контракт.
5. In-memory rate limit в dev — memoryBuckets не очищается при перезагрузке
   сервера (только по TTL 1 час). В dev может накапливаться.
6. CSP unsafe-inline для стилей — стандарт для Next.js, но можно ужесточить
   с nonce при необходимости.

### Низкий приоритет

7. Логирование — console.error в middleware и auth. Рекомендуется
   структурированное логирование (JSON) с корреляционным ID (уже есть
   x-request-id).
8. Типизация переименованных путей (`src/lib/postgrest/`) — убедиться, что
   переименование директорий не влияет на сборку и типы.

## 9. Ролевые сценарии (отчет о выполнении)

| Сценарий | Статус | Комментарий |
|---|---|---|
| Регистрация пользователя | OK | 15 шагов, anti-fraud, чёрный список, DaData, consent-проверки, прямая вставка в auth.users |
| Вход (логин) | OK | Anti-fraud 20/час, bcrypt verify, 2FA GATE, app-JWT + cookies |
| OAuth callback | OK | exchangeCodeForSession, редирект на dashboard, установка Supabase cookies |
| Обновление сессии | OK | Middleware refresh'ит токен через supabase.auth.getUser() |
| Добавление в корзину | OK | Фильтрация по user_id, идемпотентный upsert, дедуп по контент-ключу |
| Оформление заказа | OK | Серверный расчёт доставки, промокоды, бонусы, транзакция, chat-комната |
| Загрузка файлов | OK | Ролевой гвард в middleware, разграничение /api/upload vs /api/services/upload |
| CSRF-защита | OK | Double-submit cookie, timing-safe сравнение, exempt-пути вебхуков |
| Rate limiting | OK | Sliding window, IP хеширование, лимиты по действиям |
| Админ доступ | OK | requireAdmin() → ADMIN / SUPER_ADMIN, обход RLS через supabaseAdmin |

## 10. Верификация агентом (cron-наблюдение, 2026-12-17..18 UTC)

- **п.8.1 (DNS/внешний доступ)**: по внешним проверкам 2026-12-17T21:03Z и
  2026-12-18 (по сообщениям владельца) сайт доступен извне:
  `https://conditera.ru/` → 200, TLS-сертификат валиден до 2027-03-15
  (~88 дней), A-запись указывает на 185.218.111.176. Запись в roadmap об
  egress 144.31.4.41 выглядит устаревшей — удалить из roadmap при
  подтверждении владельцем.
- **п.8.2 (fallback регистрации)**: 2026-12-17 фикс внедрён как ОСНОВНОЙ путь
  (коммит b0885c30, push в main): GoTrue полностью исключён из регистрации,
  bcrypt-хеш пишется и в `auth.users.encrypted_password`, и в
  `profiles.password_hash`. Reconciliation job (сверка auth.users ↔ profiles)
  — остаётся рекомендацией, в бэклог.
- **OAuth (EXTERNAL_*)**: блок `EXTERNAL_*` добавлен в `.env.production.example`
  (b0885c30); на хосте владельца продублировать в `.env`,
  `EXTERNAL_VK_SECRET` — получить на https://id.vk.ru/.
- **Открытая P1 (вне аудита)**: 2026-12-17T21:03Z 4/5 критичных API прода
  (products, services, builder/decor-shops, recipes/marketplace) дают 500
  после ретрая при живой главной и database=ok — точечная деградация каталога,
  как PI-инцидент 2026-11-15. Проверять контейнеры/БД/pgbouncer и
  применённость миграций на проде.

— Составлено по отчёту владельца; зафиксировано в репозитории 2026-12-18.
