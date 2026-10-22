# ENVIRONMENT VARIABLES — переменные окружения Conditera

> Обновлено: 2026-10-22 · Шаблон: `.env.production.example` (fill-in placeholders).
> Правило: service-role ключи и все секреты — ТОЛЬКО в server-side env
> (`.env.production` / env_file compose / секрет-менеджер). В клиентский бандл
> попадают исключительно `NEXT_PUBLIC_*`. Значения секретов нигде не логируются
> (сканер `scripts/scan-evidence.mjs` — real=0 на tracked-файлах).

## 1. Критичные (без них приложение не стартует / деградирует небезопасно)

| Переменная | Кто читает | Поведение без неё |
|---|---|---|
| `DATABASE_URL` | postgrest/pool, db runtime, мигратор | старт невозможен |
| `JWT_SECRET` | auth.ts, postgrest/jwt.ts | **throw на загрузке в prod**; подпись JWT и shim-ключей Supabase |
| `JWT_REFRESH_SECRET` | auth.ts | отдельный секрет refresh-токенов (не производный) |
| `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` | supabase/browser/server/middleware | warn + stub → auth не работает |
| `SUPABASE_SERVICE_ROLE_KEY` | supabase/admin.ts | warn + stub, admin-операции падают в рантайме |
| `NEXT_PUBLIC_APP_URL` | app-url.ts | localhost в prod игнорируется + warn |
| `CRON_SECRET` | cron-auth.ts (timing-safe) | fail-closed: все cron-эндпоинты 401 |
| `BOT_SECRET` | chat bot-trigger | fail-closed: 503 |
| `N8N_WEBHOOK_SECRET` | webhooks/n8n, notifications/send (timing-safe) | fail-closed: 503 |
| `TFA_ENCRYPTION_KEY` | totp.ts (лениво, fail-closed) | **2FA-операции бросают ошибку в prod**; сборка/старт не требует |
| `IP_HASH_SALT` | anti-fraud.ts | предсказуемая дефолтная соль (задать обязательно) |
| `POSTGRES_PASSWORD` | docker-compose интерполяция `${…:?required}` | compose up упадёт |

## 2. Рекомендуемые для приёма реальных заказов

| Переменная | Назначение |
|---|---|
| `YOOKASSA_SHOP_ID` / `YOOKASSA_SECRET_KEY` | боевые платежи. БЕЗ них: checkout отвечает 503 до создания заказа (fail-closed); `mock_*`-платежи в prod отклоняются. Включать только с проверкой провайдера |
| `SMTP_HOST/PORT/USER/PASSWORD/FROM` | email: письма о заказах + delivery reset-password. Без SMTP: recovery — server-log режим |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHANNEL_ID` / `TELEGRAM_ADMIN_CHAT_IDS` | уведомления Telegram (опционально) |
| `OLLAMA_BASE_URL` / `OLLAMA_MODEL` / `OLLAMA_TIMEOUT_MS` | AI. Недоступность → rule-based fallback, магазин работает. Server-side only |

## 3. Опциональные / фичевые

`REDIS_URL`, `MEILI_URL` + `MEILI_MASTER_KEY`, `SENTRY_DSN`, `LOG_LEVEL`,
`DADATA_*`, `SMSRU_API_ID`, `VAPID_*` (web-push), `SENDGRID_WEBHOOK_KEY`,
`MAILGUN_SIGNING_KEY`, `TELEGRAM_WEBHOOK_SECRET`, `SIMPLEX_BRIDGE_API_KEY`
(профиль simplex), `CDN_URL`/`R2_*`, `SUPABASE_STORAGE_HOSTNAME/PROTOCOL`,
`STORAGE_BUCKET_*`, `NEXT_PUBLIC_YANDEX_METRIKA_ID`, OAuth `*_CLIENT_ID/SECRET`,
`TRUSTED_PROXY_HOPS`, `APP_VERSION`.

Полный список с примерами-заглушками: `.env.production.example`
(секции: Supabase/Postgres, JWT, payments, n8n, Ollama, SMTP, Telegram,
Storage, Simplex — каждая помечена `USER-MUST-FILL` где нужен ввод владельца).

## 4. Проверка перед стартом

```bash
bash scripts/env-check.sh production    # REQUIRED-лист + длины секретов (без вывода значений)
node scripts/deployment/smoke-local.mjs # функциональный smoke после старта
```

⚠️ **`NEXT_PUBLIC_SUPABASE_URL` инлайнится при СБОРКЕ** (в том числе в server-бандл
standalone): сменить его runtime-переменной нельзя — только пересборка
(`NEXT_PUBLIC_SUPABASE_URL=<публичный origin> bun run build`). Значение должно
совпадать с фактическим origin, на котором обслуживается приложение, иначе
server-side шим фетчит сам себя по мёртвому адресу (симптом: `TypeError: fetch failed`
в логах + 500 на API при живом health — найдено при проверке production-сборки).

## 5. Чего НЕ делать

- Не класть секреты в `src/**`, `docs/**`, логи, отчёты, коммиты (прецедент-сканер: `node scripts/scan-evidence.mjs` → real=0).
- Не использовать один секрет для двух целей (JWT_SECRET ≠ JWT_REFRESH_SECRET ≠ CRON_SECRET ≠ BOT_SECRET ≠ N8N_WEBHOOK_SECRET ≠ TFA_ENCRYPTION_KEY).
- Не выставлять `NEXT_PUBLIC_*`-префикс серверному ключу — всё с этим префиксом уходит в браузер.
