# OWNER INPUT PACK — единый пакет действий владельца до продакшена

**Создан:** 2026-11-29 (консолидация RELEASE-ROLLBACK-CHECKLIST.md §7 OI-1…OI-12, OWNER_ACTIONS_REQUIRED.md A-1…A-9, PRODUCTION_RELEASE.md §3, MONITORING.md §4–6, BACKUP_RECOVERY.md §2/§6).
**Как пользоваться:** идти сверху вниз; каждая строка — «что сделать → где → как проверить». Секреты в чат не присылать — только в env/GitHub Secrets.
**Правило репозитория:** ничего не выдумывается; пустые ячейки = нет данных в репо.

---

## Часть I. Критический путь (без этого прод невозможен)

| # | Действие | Где / команда | Проверка готовности |
|---|---|---|---|
| K-1 | **`git push origin main`** (~229 локальных коммитов; fast-forward, force не нужен) | `git push origin main` | `git status` → «up to date»; Actions видит SHA |
| K-2 | GitHub Environment `production` → **Required reviewers** = владелец | GitHub → Settings → Environments → production | Deploy-воркфлоу ждёт одобрения |
| K-3 | GitHub Secrets релиза (см. Часть III, таблица S) | GitHub → Settings → Secrets → Actions (или environment-scoped) | workflow «Deploy to Production» не падает на missing secret |
| K-4 | `.env.production` на сервере `/opt/conditera` | `cp .env.production.example .env.production` + заполнить все `⚠️ USER-MUST-FILL` | `bash scripts/env-check.sh production` → OK |
| K-5 | Staging-хост/БД + прогон SHA (Этапы 1–3 STAGING_DEPLOYMENT.md) | staging-deploy.yml | STAGING DEPLOYED |
| K-6 | Свежий бэкап БД + **test-restore** перед релизом | RELEASE-ROLLBACK-CHECKLIST.md §1.1–1.2 (шаблоны команд там же) | restore_check → `\dt` совпадает; дата в OI-5 |

## Часть II. OI-таблица (инфраструктура, недоступная из sandbox) — RELEASE-ROLLBACK-CHECKLIST §7

| # | Параметр | Где взять на сервере | Значение (владелец) |
|---|---|---|---|
| OI-1 | Ответственный за deploy/rollback (имя, канал связи) | — | |
| OI-2 | Имя контейнера `db` | `docker ps --format '{{.Names}}'` | |
| OI-3 | Частота/окно автоматических backup БД | crontab/backup-система | |
| OI-4 | Хранилище и ретеншн backup | — | |
| OI-5 | Дата последнего УСПЕШНОГО test-restore | журнал восстановлений | |
| OI-6 | Список образов + последний green-CI SHA | `docker images \| grep conditera` | |
| OI-7 | Алертинг-стек и получатели | панель мониторинга | |
| OI-8 | Фактический ingress cloudflared (service: для conditera.ru/www) | `cat ~/.cloudflared/config.yml` или `systemctl cat cloudflared` | |
| OI-9 | Слушающие адреса 3000/6432/7700/8081 → 127.0.0.1; 80/443 → 0.0.0.0 | `sudo ss -tlnp` | |
| OI-10 | Supabase-стек на хосте (Kong 8000/Studio 8100) — перепривязать на 127.0.0.1, если поднят | `docker ps` | |
| OI-11 | Контакты поддержки в футере (путь возвратов для пилота) | сайт/футер | |
| OI-12 | Провайдер production-auth (GoTrue/Supabase URL), подтверждение что dev-stub не используется | env сервера / AUTH.md | |

Заполненная OI-таблица + K-6 — условие снятия BLOCKED с backup-гейта.

## Часть III. Секреты релиза (PRODUCTION_RELEASE §3 + .env.production.example)

GitHub Secrets (workflow):

| Секрет | Назначение |
|---|---|
| `SSH_HOST`, `SSH_PORT`, `SSH_USER`, `SSH_PRIVATE_KEY` | доступ к VPS `/opt/conditera` |
| `REGISTRY_TOKEN` | PAT `read:packages` для ghcr.io |
| `POSTGRES_PASSWORD` | в migrator-контейнер (PGPASSWORD) |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL` | build-args web-образа |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID` | пост-деплой уведомление (`if: always()`) |

Ключевые переменные `.env.production` (полный список — `.env.production.example`; все `CHANGE_ME_*` заменить):

- БД: `DATABASE_URL`, `POSTGRES_PASSWORD`
- Supabase: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- Домен: `NEXT_PUBLIC_APP_URL=https://conditera.ru`
- Секреты безопасности (каждый `openssl rand -hex 32`; refresh НЕ копия JWT): `JWT_SECRET`, `JWT_REFRESH_SECRET`, `TFA_ENCRYPTION_KEY`, `IP_HASH_SALT`, `CRON_SECRET`, `BOT_SECRET`, `TELEGRAM_WEBHOOK_SECRET`
- Инфра-ключи: `MEILI_MASTER_KEY`, `N8N_API_KEY`, `N8N_ADMIN_PASSWORD`, `SIMPLEX_BRIDGE_API_KEY`
- Платежи (если в MVP): `YOOKASSA_SHOP_ID`, `YOOKASSA_SECRET_KEY` (live_)
- Почта: `SMTP_HOST/PORT/SECURE/FROM/REPLY_TO`; входящие письма — `MAILGUN_SIGNING_KEY`/`SENDGRID_WEBHOOK_KEY` (без ключа inbound-webhook 503 by design)
- OAuth: `YANDEX_*` (A-4), `GOOGLE_*`, `VK_*` (A-5), `TELEGRAM_BOT_TOKEN/CHANNEL_ID`
- Поддержка в футере: `NEXT_PUBLIC_SUPPORT_PHONE`, `NEXT_PUBLIC_SUPPORT_PHONE_HREF` (после удаления плейсхолдера телефон не рендерится без них)
- Метрика: `NEXT_PUBLIC_YANDEX_METRIKA_ID=111432662`, `YANDEX_METRIKA_OAUTH_TOKEN`, `YANDEX_GEOCODER_API_KEY`

## Часть IV. Продуктовые решения (A-4…A-9)

| # | Решение | Варианты | По умолчанию сейчас |
|---|---|---|---|
| A-4 | Yandex OAuth | создать приложение (oauth.yandex.ru/client/new), redirect `https://conditera.ru/api/auth/oauth/yandex/callback`, заполнить `YANDEX_CLIENT_ID/_SECRET` | честный 501 без creds |
| A-5 | VK ID | A: реализовать заново (ветка gate-20 УДАЛЕНА 2026-12-06 при зачистке; восстановление возможно только из SHA a7e169a…9ca33d7, требует перенумерации миграций) / B: официально исключить | fail-closed 501 + честный тост |
| A-6 | YooKassa | sandbox-магазин + webhook-URL staging, затем live-ключи | платёжный контур честно выключен |
| A-7 | n8n | `docker compose up -d n8n` + `N8N_WEBHOOK_SECRET` + Telegram-токен | stub-receiver; health показывает «ok» как stub |
| A-8 | SMTP/SMS | creds при необходимости email-уведомлений в MVP | письма деградируют честно (failed: "SMTP not configured") |
| A-9 | supabase/functions | **не деплоить** (слабый дублирующий yookassa-webhook verify_jwt=false) или удалить из проекта | не входят в Next.js-рантайм |

## Часть V. Cron/мониторинг после первого деплоя (MONITORING §4–6, BACKUP_RECOVERY §2)

| Время (UTC) | Что | Где настроить | Кто |
|---|---|---|---|
| 03:00 | Playwright E2E | e2e.yml | активно |
| 04:00 | backup + diagnostics-cleanup | maintenance.yml (`MAINTENANCE_APP_URL`/`MAINTENANCE_CRON_SECRET`) | D-EXT-3, owner approval |
| 04:00+ | restore-verify на staging | maintenance.yml | D-EXT-1 |
| 06:00 (пример) | `node scripts/ops/daily-report.mjs --notify` | crontab хоста | владелец (D-EXT-5) |

Внешние мониторы → `GET /api/health/live` (ничего не раскрывает) и `GET /api/health/ready`; расширенный `/api/health` — только для Docker/Caddy/deploy-контрактов.
RPO/RTO и офсайт-хранитель бэкапов — решение владельца (D-EXT-5); медиа-файлы бэкапом не покрываются.
Telegram — единственный канал уведомлений; второй канал (email/SMS) — решение владельца (D-EXT-4).

## Часть VI. Бэкап-контур conditera-v2 (Job 543340)

- Статус 2026-11-29: **SKIP** — каталог проекта отсутствует; запись в append-only логе: `conditera-v2/logs/agent/backup-cron.log`.
- Действие владельца: recover проекта из `conditera-pay3.bundle` (25 521 B) на целевой машине (порт БД 54330), после чего `scripts/ops/backup.sh --apply --summary` + cron заработают штатно.
- Запрещено агенту по регламенту: разворачивать проект mutation-ом из bundle, менять схему, гонять миграции/seed, трогать прод, печатать ключи.

## Часть VII. Smoke-тесты после деплоя (гейт закрытия)

1. `curl https://conditera.ru/api/health` → `"status":"ok"` (не degraded) и `version` = ожидаемому SHA.
2. SSR-критерий: `curl https://conditera.ru` без JS содержит реальный контент (не «Загрузка…»).
3. `curl https://conditera.ru/sitemap.xml` → у статичных URL нет lastmod, у кондитеров per-entity даты.
4. JSON-LD на главной → `url`/`urlTemplate` с `https://conditera.ru` (не localhost).
5. CSP-заголовки: без `'unsafe-eval'`, без localhost:8000, frame-ancestors без `http://localhost:*` (автоматика IS_PROD).
6. WebSocket-чат: `/socket.io/?EIO=4&transport=polling` → handshake 200.
7. Оплата: sandbox-цикл YooKassa (A-6) → webhook идемпотентен.
8. Регистрация/логин: Supabase creds (K-4) → 200/302, не 501.
9. `app_incidents` (админ-таб «Инциденты»): нет новых P0/P1 после релиза.
