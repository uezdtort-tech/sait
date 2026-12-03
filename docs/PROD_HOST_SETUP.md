# PROD HOST SETUP — развёртывание production на локальной машине владельца

> **Статус:** подготовлено редакторской задачей Task 3-b (2026-12-03).
> **Основание:** docs/PRODUCTION_RELEASE_CONTRACT.md — §0 (физическое размещение
> production — локальная машина владельца с белым IP) и §1 (ограничения Supabase/Docker).
> Соседние документы: docs/PRODUCTION_MIGRATION_PLAN.md (миграции),
> docs/RELEASE_CHECKLIST.md (смок-тесты), docs/DNS_SETUP.md (DNS),
> docs/operations/BACKUP_RECOVERY.md (бэкапы), docs/DEPLOYMENT.md (baseline БД).

---

## 0. Целевая архитектура (по контракту §0)

Production работает **на локальной машине владельца** (C:/Conditera.ru, Windows) с белым
(публично маршрутизируемым) IP. VPS, облачный сервер и перенос рабочей системы на внешний
хостинг целевой архитектурой **не являются**.

```
        Интернет (пользователи conditera.ru)
                     │  HTTPS 443 / HTTP 80 — ТОЛЬКО TCP
                     ▼
        Роутер владельца (белый IP)
          проброс ТОЛЬКО TCP 80 и TCP 443 → машина владельца
                     ▼
        Caddy (reverse proxy; TLS Let's Encrypt — выпуск и автопродление;
               HTTP→HTTPS редирект; маршрутизация к локальным сервисам)
          ├─ conditera.ru, www.conditera.ru   → web (Next.js, NODE_ENV=production)
          ├─ conditera.ru/api/* (auth/rest)   → Supabase runtime (ОДИН контейнер, Kong)
          ├─ n8n.conditera.ru/webhook/*       → n8n (только webhook-пути; editor НЕ наружу)
          └─ прочие поддомены по необходимости → соответствующие сервисы
                     ▼
        Внутренняя docker-сеть (порты НЕ публикуются наружу):
          supabase-runtime (PostgreSQL + GoTrue + PostgREST + Realtime +
                            Storage + Kong под supervisor — один контейнер),
          redis, meilisearch, simplex-bridge, migrator
```

### Публикуется / НЕ публикуется

| Наружу (только через Caddy, TCP 80/443) | Категорически НЕ публиковать наружу |
|---|---|
| web/API conditera.ru | PostgreSQL (5432) и Supabase internal-порты (GoTrue, PostgREST, Storage, Realtime, Kong напрямую) |
| webhook-пути n8n (по необходимости) | Redis (6379) |
| — | n8n editor UI (5678) |
| — | Docker API (2375/2376) |
| — | Meilisearch (7700), админ-интерфейсы, файловые хранилища напрямую |

Обязательные эксплуатационные требования из контракта §0:

- система автоматически стартует после перезагрузки машины и восстанавливается после
  перезапуска контейнеров/процессов;
- DNS, NAT/firewall, TLS и внешний доступ проверяются **не из LAN** (например, с мобильного
  интернета), включая сценарии потери интернет-соединения и возврата питания;
- резервные копии хранятся отдельно от рабочего диска/томов машины;
- деплой — ручное действие владельца на локальном хосте; GitHub Actions может собирать и
  проверять артефакты, но не заменяет локальный production-хост и не разворачивает сервис в облаке.

---

## 1. Чек-лист развёртывания (шаги 1–10)

Пункты проходить строго сверху вниз; пункт закрыт, только если проверено живьём
(команда/URL/скриншот), а не «по памяти».

### Шаг 1. DNS

- [ ] A-записи на белый IP: `conditera.ru` (apex), `www.conditera.ru`,
      при необходимости `n8n.conditera.ru` и другие поддомены (см. таблицу в docs/DNS_SETUP.md).
- [ ] Если DNS у Cloudflare и запись проксируется («оранжевое облако») — выпуск сертификата
      Let's Encrypt по HTTP-01 через Caddy не пройдёт: для записей, терминируемых Caddy,
      использовать **DNS only (серое облако)** либо DNS-01. Итоговое решение зафиксировать
      в docs/DNS_SETUP.md.
- [ ] Проверка: `nslookup conditera.ru` / `dig A conditera.ru +short` отвечают белым IP
      (проверить и через внешний резолвер, например dnschecker.org).

### Шаг 2. Проброс портов на роутере

- [ ] На роутере проброшены **только TCP 80 и TCP 443** на локальный IP машины владельца.
- [ ] Никаких других пробросов (5432, 6379, 5678, 2375, 7700 и т.д.), UPnP отключён.
- [ ] Внешняя проверка не из LAN (мобильный интернет + онлайн port-checker):
      80/443 доступны, остальные порты закрыты.

### Шаг 3. Docker и запуск прод-стека

- [ ] Установлен Docker (+ compose plugin), включён автозапуск Docker вместе с системой.
- [ ] Стек запускается: `docker compose -f docker-compose.yml up -d`.
      **Состав стека определяется после сведения БД по контракту §1 — двойной PostgreSQL
      запрещён.** Текущее состояние репозитория контракту НЕ соответствует:
      `docker-compose.yml` содержит `db` (PostgreSQL 18, база `conditera`), а
      `docker-compose.supabase.yml` — `supabase-db` (PostgreSQL 15.6, база `supabase`);
      web/migrator смотрят на `db/conditera`, GoTrue/REST/Storage — на `supabase-db/supabase`.
      До сведения БД (см. docs/DATABASE_CONSOLIDATION.md) и приведения Supabase runtime
      к одному контейнеру (docs/SUPABASE_SINGLE_CONTAINER_RUNTIME.md) стек в этой конфигурации
      production-стеком не считается.
- [ ] Supabase runtime работает **ОДНИМ Docker-контейнером** (supervisor внутри; процессы
      PostgreSQL/GoTrue/PostgREST/Realtime/Storage/API с readiness/health checks).
      Studio/Analytics/Vector не включать без подтверждённой необходимости.
- [ ] Старые пути деплоя **не использовать**: `scripts/deploy.sh` и
      `.github/workflows/deploy.yml` контрактом §1 помечены как не production-ready.

### Шаг 4. Генерация секретов и заполнение плейсхолдеров

- [ ] Сгенерированы секреты (Git Bash / WSL, значения никогда не печатаются в терминал):

      ```bash
      bash scripts/gen-prod-secrets.sh
      # создаёт .env.production.generated (права 600) в корне проекта
      ```

      Скрипт генерирует: `JWT_SECRET`, `JWT_REFRESH_SECRET` (48+ байт base64),
      `TFA_ENCRYPTION_KEY` (64 hex), `IP_HASH_SALT`, `CRON_SECRET`, `BOT_SECRET`,
      `TELEGRAM_WEBHOOK_SECRET`, `MAILGUN_SIGNING_KEY`, `SENDGRID_WEBHOOK_KEY`,
      `SIMPLEX_BRIDGE_API_KEY`, `MEILI_MASTER_KEY` (по 32 hex), `POSTGRES_PASSWORD`
      (24+ alnum); пытается сгенерировать пару `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`
      (EC P-256, raw → base64url; при неудаче — плейсхолдер и команда
      `npx web-push generate-vapid-keys`). В шапке файла — предупреждение «не коммитить»
      и дата генерации. Повторный запуск существующий файл не перезаписывает (защита от
      случайной перегенерации; осознанная регенерация: `FORCE=1`).

- [ ] Заполнены плейсхолдеры интеграций в копии
      `cp .env.production.generated .env.production` (править уже копию):
      - `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` — ключи из Supabase
        runtime (их скрипт сознательно НЕ генерирует);
      - `YOOKASSA_SHOP_ID`/`YOOKASSA_SECRET_KEY` — **сначала тестовый магазин** YooKassa,
        боевые `live_`-ключи только после успешного тестового контура;
      - SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_FROM`) — mail.conditera.ru /
        smtp.yandex.ru / smtp.mailgun.org;
      - Telegram (`TELEGRAM_BOT_TOKEN` от @BotFather, `TELEGRAM_CHANNEL_ID`;
        `TELEGRAM_WEBHOOK_SECRET` уже сгенерирован — передать тем же значением в
        `setWebhook`);
      - OAuth: `YANDEX_*`, `GOOGLE_*`, `VK_*` — redirect URI должны точно совпадать с
        зарегистрированными (`https://conditera.ru/api/auth/oauth/<provider>/callback`);
      - `N8N_API_KEY`, `N8N_ADMIN_PASSWORD`, `MAILGUN_SIGNING_KEY`/`SENDGRID_WEBHOOK_KEY`
        (если webhook входящих писем используется), `YANDEX_METRIKA_OAUTH_TOKEN`,
        `YANDEX_GEOCODER_API_KEY`, `VAPID_*` (если остались плейсхолдерами);
      - `DATABASE_URL` — пароль в URL должен совпадать с `POSTGRES_PASSWORD`.
- [ ] Файлы `.env.production*` никогда не коммитятся: `.gitignore` (правило `.env*`)
      уже покрывает `.env.production.generated` и `.env.production` — проверка:
      `git check-ignore -v .env.production.generated`.

### Шаг 5. NODE_ENV=production

- [ ] В `.env.production` задано `NODE_ENV=production` — в этом режиме в коде нет
      fallback-ов для секретов (см. docs/RELEASE_CHECKLIST.md §3).
- [ ] При старте web в логах нет предупреждений вида
      `[supabase/admin] SUPABASE_SERVICE_ROLE_KEY not set`.

### Шаг 6. Миграции БД

- [ ] Выполнены строго по docs/PRODUCTION_MIGRATION_PLAN.md: журнал `schema_migrations`
      (ledger), dry-run migrator-контейнера на **копии** production-БД, baseline
      существующей БД по docs/DEPLOYMENT.md.
- [ ] Миграция `0038` не существует (осознанный пропуск) — не искать и не применять.
- [ ] Правило порядка: **сначала миграции, потом код**. Перед любым применением — свежий
      бэкап с проверенным восстановлением (шаг 8).

### Шаг 7. Автозапуск после ребута и отказоустойчивость

- [ ] У всех контейнеров restart policy `unless-stopped`/`always`; Docker стартует
      автоматически (на Windows — автозапуск Docker Desktop / служба; при необходимости
      Task Scheduler со стартом стека и задержкой).
- [ ] Тест перезагрузки: ребут машины → все сервисы поднялись сами,
      `GET /api/health` → 200 снаружи.
- [ ] Тест потери интернета: отключить WAN на ~10 минут → вернуть → DNS/NAT/TLS
      восстановились, внешние пользователи работают.
- [ ] Тест потери питания: выключить/включить машину → система восстановилась без
      ручного вмешательства (контракт §0 требует проверку этих сценариев).

### Шаг 8. Бэкапы ВНЕ рабочего диска + тест восстановления

- [ ] Бэкапы пишутся на **отдельный носитель/облако**, не на тот же рабочий диск/том
      (наличие только локальной копии контрактом §0 не считается достаточной защитой).
- [ ] Формат раунда S11-A: `pg_dump` + gzip + `MANIFEST.sha256`, ротация
      **14 daily + 4 weekly**.
- [ ] Работающий в коде механизм бэкапа/восстановления и его доказательства —
      docs/operations/BACKUP_RECOVERY.md (`pg_dump → gzip` основной путь, JSON-экспорт как
      деградация; verify-restore в одноразовую БД). Бэкап, который ни разу не был
      развёрнут, считается непроверенным (DEPLOY-01 §10).
- [ ] Тест восстановления выполнен: `pg_restore --list` без ошибок + восстановление в
      throwaway-контейнер / `scripts/ops/backup-verify-restore.mjs` — PASSED.
- [ ] Перед ЛЮБЫМ изменением инфраструктуры — свежий бэкап и проверка восстановления
      (контракт §1).

### Шаг 9. Смок-тесты

- [ ] По docs/RELEASE_CHECKLIST.md: `GET /api/health` отдаёт 200 и `version` = GIT_SHA
      (образ собран с `GIT_SHA` build-arg); логин/регистрация/2FA.
- [ ] Тестовая оплата YooKassa (тестовый магазин): успех → заказ
      `payment_status=escrow`, запись `payments`; повторная доставка webhook →
      `idempotent:true` без дублей; refund полный и частичный ×2.
- [ ] Вкладки кабинетов (покупатель / кондитер / админ) открываются и показывают данные
      соответствующей роли; загрузка фото кондитером; cron-эндпоинты 401 без
      `X-Cron-Secret` и 200 с ним; письма SMTP и Telegram приходят; `/robots.txt`,
      `/sitemap.xml` → 200.

### Шаг 10. Релизный цикл — тег из sait.git

- [ ] Релиз выполняется из **тега**, а не из движущейся main:

      ```bash
      git fetch --tags
      git checkout vX.Y.Z
      # сборка/деплой этого тега локально (docker compose build/up -d)
      ```

- [ ] Обновление: `git pull --tags` → checkout следующего тега → пересборка → `up -d` →
      смок-тесты шага 9. Откат — checkout предыдущего тега (миграции forward-only,
      см. docs/operations/ROLLBACK_RUNBOOK.md).
- [ ] Не пушить изменения в main и не разворачивать их на production без отдельного
      согласования владельца (контракт §6). Релизная механика с sha-тегами образов,
      ledger-мигратором из того же SHA и healthcheck — docs/operations/PRODUCTION_RELEASE.md.

---

## 2. Связь с sait.git

- **Клон/пулл на машину владельца:** репозиторий `github.com/uezdtort-tech/sait.git`
  клонируется на локальную машину; обновление — `git fetch --tags` + checkout тега
  (шаг 10). Пуш из рабочей копии владельца выполняется только владельцем и только
  осознанно (для агентов — `scripts/git/push-sait.sh`, fast-forward, без force).
- **Секреты никогда не попадают в Git:** `.env.production*`, `.env.production.generated`,
  токены и ключи не коммитятся и не пушатся. `.gitignore` уже игнорирует `.env*`
  (шаблоны `.env.production.example` и др. — исключения, секретов не содержат).
  Регрессионный secrets-scan (scripts/regression/secrets-scan.mjs) работает в CI.
- **CI не заменяет локальный хост:** GitHub Actions собирает и проверяет артефакты
  (образы `sha-xxxxxxx` с `GIT_SHA`, тесты, Docker build), но деплой в облако не делает
  и локальный production-хост не заменяет — контракт §0. Итоговая публикация всегда
  выполняется владельцем на локальной машине из тега.

---

## 3. Опасные запреты (из контракта §1 и §6)

- **Не создавать параллельные экземпляры PostgreSQL** для одной рабочей системы;
  двойной PG (`db` + `supabase-db`) запрещён — БД сводится к одной согласованной.
- **Не удалять, пересоздавать или очищать** volumes, базы, Storage и пользовательские
  файлы в рамках «исправления инфраструктуры»: запрещены `docker compose down -v`,
  `volume rm`, `db reset`, очистка Storage и seed-команды на production.
- **Перед изменением инфраструктуры** обязательны резервная копия и проверенное
  восстановление (шаг 8).
- Не переключать `DATABASE_URL`, не менять версии PostgreSQL и не удалять второй volume
  без инвентаризации, резервной копии и проверенного плана переноса.
- Наружу не публиковать PostgreSQL/Supabase internal-порты, Redis, n8n editor,
  Docker API, админ-интерфейсы и файловые хранилища (см. таблицу в §0 этого документа).
- Не коммитить и не пушить секреты; не печатать их в логи, чаты и issue.
- Не считать релиз готовым по факту запуска контейнера или наличия кнопки OAuth:
  только проверенные живьём пользовательские сценарии (контракт §0, §5 и §6).
