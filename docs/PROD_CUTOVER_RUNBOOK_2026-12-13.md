# RUNBOOK — Реализация на локальной машине (Windows, Docker Desktop)

> Статус: активный план владельца. Дата: 2026-12-13.
> База: коммит **e978e8f5** («fix(infra): корневые поломки прода…»).
> Диагноз-источник: разбор C:\Conditera.ru от 2026-12-13 (DNS-алиас `kong`,
> битый service_role key, n8n entrypoint, Caddy→502, `$${…}` build-arg,
> полурегистры, split-brain двух PostgreSQL).
> Правила безопасности: `docs/DATABASE_CONSOLIDATION.md`
> (запрещены `down -v`, `volume rm`, перенос PGDATA между мажорными версиями
> без бэкапа и сверки). Все volume-операции — ТОЛЬКО по этому runbook.

---

## Фаза D — Диагностика «сервер не отвечает по TCP» (добавлено 2026-12-15)

> Инцидент 2026-12-15 05:00 +08: conditera.ru не принимает TCP ни на 80, ни на 443;
> DNS корректен (conditera.ru → 185.218.111.176); TLS-handshake невозможен
> (соединение обрывается до ответа ClientHello). Накануне всё было 200.
> Это отказ УРОВНЯ ХОСТА — до Фаз 0–8 (cutover) не переходить, пока хост не отвечает.

Дерево решений (в порядке проверки):

1. **Исключить блокировку своей сети** — открыть `https://conditera.ru` с другой
   сети (телефон в LTE, другой провайдер). Если открылось — проблема в egress/фильтре
   между вами и сервером (см. п.5), если нет — продолжать вниз.
2. **Панель хостера** (185.218.111.176):
   - статус виртуальной машины: запущена/остановлена/перезагружается;
   - не истекла ли оплата / нет ли приостановки услуг (частая причина «внезапного» молчания);
   - нет ли алертов DDoS-защиты: многие фильтры «сбрасывают» SYN при атаке
     или при ложном срабатывании — снаружи это выглядит именно как TCP timeout;
   - попытка VNC/консоли хостера — обходит зависшую сеть.
3. **Если VM запущена, но портов нет** — зайти через консоль хостера и проверить
   firewall на самой машине (`iptables -L -n`, `nft list ruleset`, `ufw status`),
   состояние диска (`df -h` — забитый диск валит докер/Caddy), память (`free -m`).
4. **Если VM остановлена** — старт из панели, затем `docker ps` (все ли контейнеры
   поднялись), `docker compose ps` (healthcheck'и), после чего продолжать runbook с Фазы 0
   (бэкапы — обязательно, даже если всё «выглядит целым»).
5. **Если с других сетей тоже молчит, а VM в панели «running»** — тикет хостеру:
   «host не отвечает на TCP 80/443, ICMP недоступен, консоль/VNC проверьте» + приложить
   вывод `curl -v --connect-timeout 10 https://conditera.ru` и трассировку.

Эскалация фиксирована в журнале дежурства: `logs/agent/production-watch.log`.

---

## Фаза 0 — Бэкапы (перед ЛЮБЫМ изменением, не пропускать)

Выполнять в Git Bash в каталоге старого чекаута `C:\Conditera.ru`.

```bash
mkdir -p ../conditera-backup-20261213 && cd ../conditera-backup-20261213

# 0.1 Логический дамп канонической БД (265 таблиц, 113 миграций, сиды)
docker exec conditera-db pg_dump -U conditera -d conditera -Fc \
  -f /tmp/conditera-db-full.dump
docker cp conditera-db:/tmp/conditera-db-full.dump .

# 0.2 Логический дамп legacy CLI-БД (4 таблицы — «тестовая БД»)
docker exec supabase_db_conditera pg_dump -U supabase -d supabase -Fc \
  -f /tmp/supabase-cli-legacy.dump
docker cp supabase_db_conditera:/tmp/supabase-cli-legacy.dump .

# 0.3 Сырые тома (страховка на случай проблем с pg_dump)
docker run --rm -v postgres_data_v17:/src -v "$(pwd)":/dst alpine \
  tar czf /dst/postgres_data_v17.volume.tar.gz -C /src .
docker volume ls | grep -i supabase   # определить имя тома CLI-стека, повторить по аналогии

# 0.4 Файлы uploads (медиа web-контейнера)
docker cp conditera-web:/app/upload ./upload-backup
```

Проверка восстановления: `docker exec conditera-db pg_restore -U conditera -d postgres --list /tmp/conditera-db-full.dump | head` — дамп читается.

---

## Фаза 1 — Свежий чекаут вместо патчей старого (Plan A)

Старый checkout `C:\Conditera.ru` несёт: неприменённые CRLF-патчи, вложенные
копии (`Conditera.ru/`, `run/desktop/…`), submodule-само-ссылку и правки OAuth
для устаревшей архитектуры. Патчить его нецелесообразно — **клонируем заново**.

```bash
cd /c/
git clone https://<ВАШ_ТОКЕН>@github.com/uezdtort-tech/sait.git Conditera-v2
cd Conditera-v2
git config core.autocrlf false
git log --oneline -1   # ожидание: e978e8f5 fix(infra)…

# Перенести НЕКОММИТЯЩИЕСЯ файлы из старого каталога:
cp /c/Conditera.ru/.env            .env
cp /c/Conditera.ru/.env.production .env.production
# при наличии: mailu.env, .cloudflared/, прочие локальные не-tracked файлы

# Старый каталог НЕ удалять до Фазы 8 — это роль отката.
```

---

## Фаза 2 — Секреты (`.env` и `.env.production`)

### 2.1 Чек-лист обязательных переменных (оба файла согласованы)

| Переменная | Значение | Примечание |
|---|---|---|
| `JWT_SECRET` | реальный секрет стека | тем подписан валидный anon-ключ |
| `POSTGRES_PASSWORD` | пароль supabase-db | требуется мигратором (`:?` fail-fast) |
| `SUPABASE_DATABASE_URL` | `postgresql://supabase:<POSTGRES_PASSWORD>@supabase-db:5432/supabase` | host = **имя сервиса**, не localhost, не conditera-db |
| `STORAGE_UPSTREAM_URL` | `http://supabase-storage:5000` | реальный Storage вместо дискового шима |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://conditera.ru/api` | **суффикс `/api` ОБЯЗАТЕЛЕН** |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | валидный anon JWT | **обязательно в `.env`** — из него build-arg сборки web |
| `SUPABASE_SERVICE_ROLE_KEY` | перегенерировать (2.2) | сейчас payload битый |
| `MEILI_MASTER_KEY`, `CRON_SECRET`, `N8N_ADMIN_PASSWORD`, `N8N_WEBHOOK_SECRET`, `BOT_SECRET` | непустые | compose fail-fast без них |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID`, `TELEGRAM_ADMIN_CHAT_IDS` | токен бота | |
| `SMTP_HOST/PORT/USER/PASSWORD/FROM` | SMTP-провайдер или `mailu` | почтовый пакет дашбордов |
| `YANDEX_CLIENT_ID/SECRET/REDIRECT`, `VK_*`, `GOOGLE_*` | уже заданы | redirect-URI сверить с провайдерами |
| ~~`SUPABASE_INTERNAL_URL=http://kong:8000`~~ | **УДАЛИТЬ** | compose задаёт каноническое значение сам |
| ~~`SUPABASE_PRIVATE_URL`~~ | **УДАЛИТЬ** | мёртвый адрес из старого .env |

### 2.2 Перегенерация service_role key (лечение «invalid JWT»)

```bash
# Git Bash:
export JWT_SECRET=$(grep '^JWT_SECRET=' .env.production | cut -d= -f2-)
node scripts/ops/regenerate-service-key.mjs          # service_role
node scripts/ops/regenerate-service-key.mjs --anon   # + anon (опционально)
```
PowerShell-вариант: `$env:JWT_SECRET=(Select-String '^JWT_SECRET=' .env.production).Line.Split('=')[1]`

Выведенные значения вставить в **оба** файла (`SUPABASE_SERVICE_ROLE_KEY`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY`). Проверка сегмента:

```bash
node -e "const k=process.argv[1]; JSON.parse(Buffer.from(k.split('.')[1],'base64url').toString()); console.log('payload OK')" "<SERVICE_KEY>"
```

---

## Фаза 3 — Cutover БД: единый supabase-db (ADR 0001)

Цель: одна БД = `conditera-supabase-db` (схема = 113 миграций), данные
перенесены из `conditera-db`. Устаревшая «тестовая БД» CLI-стека (4 таблицы)
списывается после бэкапа Фазы 0 — **это явное решение владельца в рамках
данного runbook**.

```bash
COMPOSE="docker compose -f docker-compose.yml -f docker-compose.supabase.yml"
```

### 3.1 Остановить запись
```bash
docker rm -f conditera-web conditera-caddy conditera-chat conditera-n8n \
  conditera-redis conditera-meilisearch 2>/dev/null
# (имена совпадают с новыми — иначе на Фазе 4 будет name conflict)
```

### 3.2 Свежий дамп перед конверсией
Повторить шаги 0.1 (conditera-db) — это финальный срез данных.

### 3.3 Списать legacy CLI-стек (после бэкапа)
```bash
docker ps -a --format '{{.Names}}' | grep -E 'supabase_(db|kong|auth|rest|storage|realtime|studio|meta|edge|analytics|vector|pooler|imgproxy)_conditera'
docker rm -f <каждое имя из списка>
docker network rm supabase_network_conditera 2>/dev/null
docker volume rm <том CLI-БД из Фазы 0.3> 2>/dev/null   # ТОЛЬКО после бэкапа
```

### 3.4 Поднять БД единого стека и применить схему
```bash
$COMPOSE up -d supabase-db
$COMPOSE ps                          # supabase-db → healthy
$COMPOSE run --rm supabase-app-migrator   # SEED_MODE=none (prod), fail-fast
docker exec conditera-supabase-db psql -U supabase -d supabase -tAc \
  "SELECT count(*) FROM public.schema_migrations;"   # ожидание: 113
```

### 3.5 Восстановить ДАННЫЕ из conditera-db (data-only)
```bash
docker cp ../conditera-backup-20261213/conditera-db-full.dump conditera-supabase-db:/tmp/
docker exec conditera-supabase-db pg_restore -U supabase -d supabase \
  --data-only --no-owner --disable-triggers --single-transaction /tmp/conditera-db-full.dump
# data-only дамп содержит setval() для последовательностей — счётчики id корректны
```
Примечание: строки `auth.users` (17) и `auth.identities` входят в дамп —
восстанавливаются тем же способом; дубли по ключам полностью совпадающих
схем исключены (схема только что создана миграциями 0001–0113 того же
репозитория, что строил conditera-db).

### 3.6 ГЕЙТЫ СВЕРКИ (обязательно, до включения трафика)
```bash
docker exec conditera-supabase-db psql -U supabase -d supabase -c "
SELECT 'products' t, count(*) FROM public.products
UNION ALL SELECT 'categories', count(*) FROM public.categories
UNION ALL SELECT 'fillings', count(*) FROM public.fillings
UNION ALL SELECT 'confectioners', count(*) FROM public.profiles WHERE role='CONFECTIONER'
UNION ALL SELECT 'menu_items', count(*) FROM public.menu_items
UNION ALL SELECT 'role_permissions', count(*) FROM public.role_permission
UNION ALL SELECT 'profiles', count(*) FROM public.profiles
UNION ALL SELECT 'auth.users', count(*) FROM auth.users
UNION ALL SELECT 'orders', count(*) FROM public.orders;"
```
Ожидания (по разбору владельца): products **12**, categories **28**,
fillings **45**, confectioners **5**, menu_items **26**, role_permissions **51**,
profiles **18**, auth.users **17**, orders — сверить с дампом.
Дополнительно: суммы финансовых ledger/escrow до/после равны; 3–5 случайных
UUID совпадают. При расхождении — стоп, откат по Фазе 8, не чинить на живую.

### 3.7 FALLBACK (решение владельца, если restore не проходит гейты)
```bash
docker compose -f docker-compose.supabase.yml down
docker volume rm <том supabase_db_data>
$COMPOSE up -d supabase-db
SEED_MODE=demo FRESH_DB=1 $COMPOSE run --rm supabase-app-migrator
```
Каталог/витрина/меню заполнятся демо-сидами; существующие учётки исчезнут —
пользователи регистрируются заново (полурегистры всё равно подлежат чистке).

---

## Фаза 4 — Сборка и запуск единого стека

```bash
# 4.1 Сборка web: build-args возьмёт из .env — РЕАЛЬНЫЙ anon-ключ попадёт
#     в бандл (исправленный $${…}-баг), GIT_SHA — версия в /api/health
WEB_TAG=$(git rev-parse --short=7 HEAD)
WEB_TAG=$WEB_TAG $COMPOSE build web

# 4.2 Проверка бандла: литерал-плейсхолдер = признак старого бага
$COMPOSE up -d web
docker exec conditera-web sh -c \
  "grep -rl '\${NEXT_PUBLIC_SUPABASE_ANON_KEY}' .next/static/chunks | head -3"
# ожидание: ПУСТО. (Строка-фолбэк "stub-anon-key" в коде lib присутствует
# всегда — диагностике она не показатель; показатель — отсутствие литерала
# "${NEXT_PUBLIC_SUPABASE_ANON_KEY}" и наличие в бандле eyJ…-ключа.)

# 4.3 Полный стек
$COMPOSE up -d
$COMPOSE ps    # все healthy: web, supabase-db, supabase-kong, supabase-auth,
               # supabase-rest, supabase-storage, supabase-realtime, caddy,
               # n8n, redis, meilisearch, chat-service

# 4.4 Снести legacy app-Postgres (данные уже перенесены, том ждёт Фазы 8)
docker rm -f conditera-db conditera-pgbouncer 2>/dev/null
docker network rm conditeraru_conditera-net 2>/dev/null
```

---

## Фаза 5 — Проверка корневых поломок (золотой путь)

```bash
# 5.1 Kong/GoTrue живы (раньше: 502/unreachable)
curl -s https://conditera.ru/api/auth/v1/health | head -c 200

# 5.2 Service key валиден (раньше: «could not JSON decode claim»)
curl -s -H "Authorization: Bearer $(grep '^SUPABASE_SERVICE_ROLE_KEY=' .env.production | cut -d= -f2-)" \
  "https://conditera.ru/api/rest/v1/profiles?select=id&limit=1" | head -c 200

# 5.3 Каталог через Kong (раньше: таймауты 4/5 API)
curl -s "https://conditera.ru/api/rest/v1/products?select=id,name&limit=3" | head -c 300
curl -s https://conditera.ru/api/products -o /dev/null -w '%{http_code}\n'   # 200

# 5.4 Caddy healthy (раньше: unhealthy)
docker inspect conditera-caddy --format '{{.State.Health.Status}}'   # healthy
curl -s https://conditera.ru/healthz                                  # OK
```

Регистрация/логин/OAuth (браузер):
1. Регистрация нового `probe-<timestamp>@conditera.ru` → 201, строка в `profiles`;
2. Вход этим email → 200, сессия;
3. `GET https://conditera.ru/api/auth/oauth/yandex` → 302 на `oauth.yandex.ru`;
   полный цикл Yandex → VK → Google;
4. Повторная регистрация `uezdtort@gmail.com` — СНАЧАЛА шаг 5.5.

```bash
# 5.5 Полурегистры (блокировали повторную регистрацию двух email)
docker exec -i conditera-supabase-db psql -U supabase -d supabase \
  < scripts/ops/fix-half-registered-users.sql   # Раздел 1 — диагностика
# сверить: uezdtort@gmail.com, test-user-12345@conditera.ru, без заказов
# → раскомментировать Раздел 2 → выполнить → Раздел 1 пуст → оба email свободны
```

---

## Фаза 6 — n8n (реальное развёртывание, не заглушка)

```bash
$COMPOSE up -d --force-recreate n8n
docker logs conditera-n8n --tail 30
# ожидание: нет «Error: Command "sh" not found»; строки [n8n-bootstrap] import
curl -s http://localhost:5678/healthz && echo " n8n healthz OK"
```
1. Первый вход `https://conditera.ru/n8n/` → создать owner-аккаунт
   (в n8n 2.x `N8N_BASIC_AUTH_*` игнорируются — это норма);
2. Воркфлоу импортированы из `n8n/` репо (маркер `.conditera-workflows.sha256`);
   в UI убедиться: сценарии «брошенная корзина», «дайджест», «сгорание бонусов»
   **active=true**; тестовый прогон вручную → execution success;
3. Webhook-смоук: `POST https://conditera.ru/n8n/webhook/<путь воркфлоу>` → 200.

---

## Фаза 7 — Email-пакет и Telegram (дашборды)

```bash
# Email: SMTP_PASSWORD задан → тест отправки из админ-дашборда
# (рассылка/уведомления) — письмо приходит на support@conditera.ru.
# Telegram: worker long-polling (коммит e3559c42)
docker logs conditera-web 2>&1 | grep -i telegram | tail -5
# тест: событие заказа → сообщение в TELEGRAM_CHANNEL_ID
```

---

## Фаза 8 — Финальная сверка и утилизация (через 3–7 дней стабильной работы)

1. Полный чек-лист сценариев ТЗ §12: гость → каталог → конструктор → корзина →
   заказ; кабинет кондитера; админ-дашборд (почта/Telegram работают); чат;
   поиск Meilisearch; Storage: загрузка медиа товара → файл в бакете
   `product-media` (реальный supabase-storage, не дисковый шим).
2. Только после этого — физическая утилизация legacy:
   ```bash
   docker volume rm postgres_data_v17        # данные conditera-db (дамп в backup-каталоге)
   rm -rf /c/Conditera.ru                    # старый checkout
   ```
3. CI: при решении о staging — repo variable `ENABLE_STAGING_DEPLOY=true`
   + секреты `STAGING_*`; `deploy.yml` уже переведён на merged-стек
   (guard остаётся до решения о VPS-цели).

---

## Матрица ответственности

| Шаг | Кто |
|---|---|
| Фазы 0–8, все команды | владелец (или сессия-агент на машине, по этому документу) |
| Секреты/токены провайдеров | владелец (в репо не коммитятся) |
| Решение SEED_MODE=demo вместо restore | владелец (явный выбор, §3.7) |
| volume rm / rm старого checkout | ТОЛЬКО после гейтов Фазы 8.1 |
