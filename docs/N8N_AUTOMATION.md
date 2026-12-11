# n8n-автоматизация — каноничная папка, импорт, эксплуатация

> Инструкция для агента/разработчика. До 2026-12-05 воркфлоу были разбросаны
> по `n8n-workflows/` и `automation/` (последняя в контейнер НЕ монтировалась —
> мёртвые файлы). Теперь всё в одной каноничной папке `n8n-workflows/` (29
> файлов), актуализировано под **n8n 2.49.5**. AI-помощник чата описан в
> `docs/AI_CHAT_ASSISTANT.md`.

---

## 1. Инфраструктура и версии

| Компонент | Значение |
|---|---|
| Версия n8n (пин) | `n8nio/n8n:2.50.7` — `docker-compose.yml` (prod) и `docker-compose.dev.yml` (dev синхронизирован) |
| Каноничная папка | `./n8n-workflows` → монтируется в контейнер как `/imports` |
| Авто-импорт | `scripts/n8n-entrypoint.sh` (sha256-маркер: ре-импорт только при изменении файлов) |
| Upgrade-чеклист | `docs/N8N_UPGRADE_CHECKLIST.md` (1.95.0 → 2.49.5, backup volume ДО первого старта 2.x — обратной миграции нет) |

**Консолидация (2026-12-05):** `automation/` удалена; её 3 файла перенесены в
`n8n-workflows/` (22, 27, 28). Папка `automation/` больше не существует —
новые воркфлоу кладём только в `n8n-workflows/`.

## 2. Миграция нод под n8n 2.x

Все 29 файлов проходят проверку typeVersion и структуры (валидатор, §4):

| Нода | Было | Стало | Миграция схемы |
|---|---|---|---|
| `scheduleTrigger` | 1 (файлы 17–21) | 1.2 | да: интервал перенесён в `parameters.rule.interval[]` (в 17–21 он лежал вне `parameters` — n8n молча игнорировал; дефект исправлен) |
| `set` | 1 (файлы 23–25) | 3.4 | да: `values.string[]` → `assignments.assignations[]` c `id`/`type` (формат по эталону 26-conditera-event-bus) |
| `webhook` | 1 (23–25) | 2 | параметры совместимы |
| `respondToWebhook` | 1 (06, 11, 23–25) | 1.4 | параметры совместимы |
| `httpRequest` | 4 / 4.1 | 4.2 | параметры совместимы |
| `code` | 2 | 2 | без изменений (актуальна) |

## 3. Инвентарь (29 воркфлоу)

| Файл | Назначение | Триггер |
|---|---|---|
| 01-abandoned-cart | Брошенная корзина → напоминание | cron |
| 02-weekly-digest | Еженедельный дайджест | cron |
| 03-expiring-bonuses | Сгорающие бонусы → уведомления | cron |
| 04-backup | Бэкап | cron |
| 05-cleanup | Чистка | cron |
| 06-content-moderation | Модерация контента | webhook |
| 07-crm-integration | CRM-интеграция | cron |
| 08-demand-forecasting | Прогноз спроса | cron |
| 09-delivery-management | Управление доставкой | cron |
| 10-dynamic-pricing | Динамическое ценообразование | cron |
| 11-image-processing | Обработка изображений | webhook |
| 12-inventory-management | Складской учёт | cron |
| 13-order-processing | Обработка заказов | cron |
| 14-user-reenagement | Ре-энгейджмент пользователей | cron |
| 15-report-generation | Генерация отчётов | cron |
| 16-review-analysis | Анализ отзывов | cron |
| 17-quality-inspections | Контроль качества (раз в 168ч) | cron |
| 18-certification-reminders | Напоминания о сертификации | cron |
| 19-taster-assignment | Назначение дегустаторов | cron |
| 20-franchisee-reports | Отчёты франчайзи | cron |
| 21-pp-certification | ПП-сертификация | cron |
| **22-daily-digest** | Ежедневный дайджест 09:00 MSK → `GET /api/cron/weekly-digest` → `POST /api/cron/status` | cron |
| 23-ai-confectioner-onboarding | AI-помощь заполнения профиля кондитера (Ollama) | webhook |
| 24-ai-fillings-moderation | AI-модерация начинок (Ollama) | webhook |
| 25-ai-smart-cake-search | AI-умный подбор торта (Ollama) | webhook |
| 26-conditera-event-bus | Приём событий платформы `conditera-*` (см. §6) | webhook ×N |
| **27-auto-approve** | Авто-подтверждение кондитеров (DaData), каждые 30 мин → `GET /api/cron/auto-approve` | cron |
| **28-order-telegram** | Новый заказ → Telegram sendMessage | webhook |
| **29-channel-auto-post** | Автопостинг одобренных публикаций канала в Telegram, каждые 30 мин → `POST /api/channel/auto-post` | cron |

22/27/28 — бывшие файлы `automation/` (уже с актуальными версиями нод).
29 — контур «карточка публикации → согласование админа → лента + Telegram»
(см. `/api/channel/posts`, `/api/channel/posts/[id]/moderate`).

## 4. Валидатор (gate перед коммитом)

```bash
node scripts/validate-n8n-workflows.mjs
# Ожидаем: «Итог: 29/29 OK», exit 0.
```

Проверяет: JSON/структуру (`name`, `nodes`, `connections`), уникальность имён
нод, ссылки connections → существующие ноды, минимальные typeVersion
(scheduleTrigger≥1.2, set≥3.4, webhook≥2, respondToWebhook≥1.4,
httpRequest≥4.2, code≥2), схему scheduleTrigger@1.2 (`rule.interval`) и
set@3.4 (`assignments`). Новые воркфлоу должны проходить до push
(CI-джоба Evidence hygiene их не валидирует — это локальный gate).

## 5. Импорт и активация

### Автоматически (рекомендуется)

При старте production Compose контейнера запускается `scripts/n8n-entrypoint.sh`:
1. Создаёт/мигрирует БД n8n (SQLite volume `n8n_data`).
2. Импортирует `/imports/*.json` (id каждого файла — стабильный ключ).
3. Применяет флаг `active` из каждого JSON; маркер
   `.conditera-workflows.sha256` — без изменений файлов повторного импорта нет.

В репозитории 29 файлов: 16 отмечены `active: true`, 13 — `active: false`.
Последние останутся выключенными. Импорт не добавляет отсутствующие n8n
credentials и не превращает узлы-заглушки `NoOp` в бизнес-действия.

### Вручную (одиночный файл)

```bash
docker compose exec n8n sh -lc \
  'n8n import:workflow --input=/imports/22-daily-digest.json && n8n update:workflow --id=<id> --active=true'
# или через UI: Workflows → Import from file
```

### Первый вход в UI (n8n 2.x)

Basic auth игнорируется: первый вход показывает **Set up owner account** —
задать email/пароль владельца n8n. ⚠️ ПАРОЛЬ РОТИРОВАТЬ: в git-истории
репозитория (старый `automation/README.md`) фигурировал реальный пароль n8n —
считать скомпрометированным и сменить при первом входе (коммит с ним уже
запушен в sait.git).

## 6. Событийный контракт платформа → n8n

Приложение эмитит события fail-safe (`src/lib/n8n.ts`, `emitEvent()`):

```
POST {N8N_WEBHOOK_BASE_URL}/conditera-{type}
Заголовок: X-N8N-Secret (если задан N8N_WEBHOOK_SECRET)
Тело: {type, payload, occurredAt, source}; таймаут 3с; сбои → dead-letter
      (audit_log "n8n.dead-letter", видны в админ-дашборде n8n-automation)
```

Типы: `order.created`, `order.paid`, `order.status_changed`, `order.cancelled`,
`refund.created`, `refund.completed`, `chat.message.created`,
`inventory.low`, `service.booking.created`, `inquiry.created`.

Приёмник — воркфлоу **26-conditera-event-bus** (webhook-ноды на каждый тип).
Обратный канал (n8n → приложение): `/api/webhooks/n8n` (constant-time гвард
`X-N8N-Secret`). События эмитятся ПОСЛЕ успешной записи в БД и никогда не
роняют основной путь.

Env веб-контейнера: `N8N_WEBHOOK_BASE_URL` (напр.
`http://n8n:5678/webhook`), `N8N_WEBHOOK_SECRET`. Не заданы → события не отправляются
(no-op, лог 1 раз/процесс) — это штатный режим без n8n.

## 7. Переменные n8n-воркфлоу

| Переменная | Использование |
|---|---|
| `CRON_SECRET` / `$env.CRON_SECRET` | заголовок `X-Cron-Secret` для cron-эндпоинтов (`src/lib/cron-auth.ts`); в compose передаётся в n8n-контейнер |
| `OLLAMA_HOST` (default `http://host.docker.internal:11434`) | AI-воркфлоу 23/24/25 — адрес Ollama |
| `LLM_MODEL` (default `qwen2.5:7b`) | AI-воркфлоу 23/24/25 — модель |
| `CONDITERA_TG_BOT_TOKEN`, `CONDITERA_TG_CHAT_ID` | 28-order-telegram (токен бота, получатель `@conditera`) |
| `N8N_ENCRYPTION_KEY` | шифрование кредов n8n (вне репо) |

## 8. Как добавить новый воркфлоу

1. Скопировать ближайший по типу JSON из `n8n-workflows/`, присвоить:
   свободный номер `NN-name.json`, уникальный `id` (uuid), осмысленный `name`.
2. Проверить ноды на актуальные typeVersion (§2) — `node scripts/validate-n8n-workflows.mjs`.
3. Коммит + push → на проде `docker compose up -d n8n` (entrypoint импортирует
   по sha256 автоматически).
4. Мутации/cron-эндпоинты требуют `X-Cron-Secret`; история прогонов —
   `POST /api/cron/status` → админ-дашборд (n8n-automation-dashboard).
5. Не хранить секреты в JSON воркфлоу: только `$env.*` ссылки или креды n8n.

## 9. Диагностика

| Симптом | Проверка |
|---|---|
| Воркфлоу не появился после `up -d n8n` | `docker compose logs n8n \| grep conditera`; sha256-маркер `/home/node/.n8n/.conditera-workflows.sha256` |
| Webhook не отвечает 404 | активен ли воркфлоу (toggle в UI); `N8N_WEBHOOK_URL=https://conditera.ru/n8n/` и Caddy reverse proxy |
| Cron-эндпоинт 401 | совпадение `CRON_SECRET` в n8n-контейнере и web |
| Событие потерялось | dead-letter в audit_log (`n8n.dead-letter`) + админ-дашборд; частая причина — n8n не поднят (fail-safe no-op) |
| AI-воркфлоу 23/24/25 молчат | доступность Ollama из n8n-контейнера: `OLLAMA_HOST`; модель существует: `ollama list` |
