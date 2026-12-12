# 📱 Telegram Bot + Канал — настройка

> Пошаговая инструкция по созданию бота и канала для уведомлений «Уездного кондитера».

---

## 📋 Что вы получите

1. **Telegram-канал** — куда бот отправляет уведомления:
   - 🛒 Новый заказ (номер, клиент, сумма, состав)
   - 📞 Новый лид (имя, контакты, источник)
   - 🎫 Новый тикет поддержки (тема, приоритет, категория)
   - 💳 Оплата получена (сумма, заказ)
   - 👤 Новая регистрация пользователя
   - ❌ Ошибки приложения

2. **Telegram-бот** — команды для клиентов и админов (реализация:
   `src/lib/telegram-bot.ts` + `src/app/api/telegram/webhook/route.ts`):
   - `/start` — приветствие
   - `/help` — список команд
   - `/catalog` — ссылка на каталог
   - `/orders` — последние заказы привязанного пользователя
   - `/track UK-2025-0234` — отследить заказ по номеру
   - `/support` — контакты поддержки
   - `/contacts` — контакты кондитеров
   - `/link КОД` — привязать аккаунт (код из профиля на сайте)
   - `/unlink` — отвязать аккаунт от Telegram
   - Свободные вопросы (без слэша) — ответ по базе знаний (RAG,
     `knowledge_base`, миграция 0096; LLM недоступен → текст статьи)
   - `/stats` (админ) — статистика платформы
   - `/health` (админ) — статус сервисов
   - `/broadcast` (админ) — рассылка в канал

---

## 🚀 Настройка за 10 минут

### Шаг 1: Создать бота через @BotFather

1. Откройте Telegram, найдите **@BotFather**
2. Отправьте `/newbot`
3. Введите имя бота: `Уездный кондитер`
4. Введите username: `conditera_bot` (должен заканчиваться на `_bot`)
5. BotFather пришлёт **токен** вида:
   ```
   7891234567:AAEhBP-3Xy7vMn2KqLp5R8sT6uW9xYzAbCdEf
   ```
6. Скопируйте токен → это `TELEGRAM_BOT_TOKEN`

### Шаг 2: Создать Telegram-канал

1. В Telegram: **Меню → Создать канал**
2. Имя: `Уездный кондитер — Уведомления`
3. Описание: `Заказы, лиды, тикеты, ошибки`
4. Тип: **Приватный** (рекомендуется) или Публичный
5. Создайте канал

### Шаг 3: Добавить бота в канал администратором

1. Откройте канал → **Информация → Подписчики**
2. Найдите вашего бота по username (`@conditera_bot`)
3. Добавьте его как **администратора**
4. Дайте права:
   - ✅ Публикация сообщений
   - ✅ Редактирование сообщений
   - ✅ Удаление сообщений (опционально)
   - ❌ Добавление подписчиков (не нужно)

### Шаг 4: Получить ID канала

#### Для публичного канала:
- ID = `@username_канала` (например `@conditera_alerts`)

#### Для приватного канала:
1. Напишите любое сообщение в канал
2. Перешлите это сообщение боту **@userinfobot**
3. Бот пришлёт ID вида `-1001234567890`
4. Это и есть `TELEGRAM_CHANNEL_ID`

### Шаг 5: Получить ваш chat ID (для админ-команд)

1. Напишите боту **@userinfobot** сообщение `/start`
2. Бот пришлёт ваш ID (например `123456789`)
3. Это ваш `TELEGRAM_ADMIN_CHAT_IDS` (можно несколько через запятую)

### Шаг 6: Заполнить .env.local (dev) / .env.production (prod)

```env
# Telegram Bot — обязательно для бота
TELEGRAM_BOT_TOKEN=7891234567:AAEhBP-3Xy7vMn2KqLp5R8sT6uW9xYzAbCdEf

# Секрет webhook-роута: Telegram присылает его в каждом update в заголовке
# X-Telegram-Bot-Api-Secret-Token; роут сверяет timing-safe. Формат:
# 1-256 символов [A-Za-z0-9_-]; в production placeholder (CHANGE_ME/dev_)
# отклоняется (fail-closed 503). Обязателен в ОБОИХ режимах (webhook и
# long-polling), потому что проверяет его сам /api/telegram/webhook.
TELEGRAM_WEBHOOK_SECRET=сгенерируйте_случайную_строку_например_openssl_rand_hex_32

# Куда бот шлёт уведомления о заказах/лидах/тикетах
TELEGRAM_CHANNEL_ID=-1001234567890

# chat_id админов для /stats, /health, /broadcast (через запятую)
TELEGRAM_ADMIN_CHAT_IDS=123456789,987654321

# Базовый URL приложения (для ссылок в сообщениях бота)
NEXT_PUBLIC_APP_URL=https://conditera.ru
```

### Шаг 7: Выбрать режим приёма обновлений — ИХ ДВА

Обновления (`/start`, `/link КОД`, вопросы) попадают в один и тот же роут
`POST /api/telegram/webhook` — различается только КТО их туда доставляет:

#### Режим A — Long-polling воркер (dev/песочница/стейдж; НЕ требует публичного URL)

Мини-сервис `mini-services/telegram-poller` сам забирает апдейты у Telegram
(`getUpdates`, long poll до 25 с — пустой интервал не грузит CPU) и POST-ит их
на `${APP_URL}/api/telegram/webhook` с тем же секрет-заголовком. Offset
двигается только после 2xx — при падении Next.js ничего не теряется; сетевые
ошибки — экспоненциальный backoff 1с→60с.

```bash
cd mini-services/telegram-poller && bun run dev
# или bun run start
```

- Без `TELEGRAM_BOT_TOKEN` воркер честно завершается: «TELEGRAM_BOT_TOKEN не
  задан — poller не запущен (задай токен в .env.local)».
- Health-эндпоинт: `GET http://127.0.0.1:3032/health` →
  `{status, tokenSet, lastUpdateId, updatesProcessed, ...}`
  (порт — `TG_POLLER_HEALTH_PORT`, дефолт 3032).
- env воркера: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`,
  `APP_URL` (куда POST-ить апдейты, дефолт `http://127.0.0.1:3000`),
  `TG_POLLER_HEALTH_PORT`. Как и в cron-runner, значения читаются из
  `process.env`, а если пусто — парсятся из корневого `.env.local`.
- Уточнение для dev: если запускаете воркер и рядом нет Next — задайте
  `APP_URL=http://127.0.0.1:3000` явно.
- Проверка без токена: `/tmp/test-telegram-flow.sh` (мок-тест логики бота
  через dev dry-run webhook-роута — ответы бота возвращаются в `dev_replies`).

#### Режим B — Webhook на проде (нужен публичный HTTPS-URL)

После деплоя выполните:

```bash
# Через cron-secret
curl -X POST https://conditera.ru/api/telegram/setup-webhook \
  -H "X-Cron-Secret: $CRON_SECRET"

# Или с JWT админа
curl -X POST https://conditera.ru/api/telegram/setup-webhook \
  -H "Authorization: Bearer <admin-jwt>"
```

Роут параллельно: `getMe` (проверка токена) + `setWebhook(url, secret_token)` +
`setMyCommands` + тестовое сообщение в канал. **Внимание:** webhook и
long-polling нельзя держать одновременно — Telegram удалит `getUpdates`-очередь
при `setWebhook` (и наоборот). Один бот — один активный режим.

**Ответ:**
```json
{
  "success": true,
  "bot": {
    "username": "conditera_bot",
    "firstName": "Уездный кондитер"
  },
  "webhook": {
    "url": "https://conditera.ru/api/telegram/webhook",
    "set": true
  },
  "commands": true,
  "channelTest": true
}
```

### Шаг 8: Проверить

1. **Отправьте боту** `/start` — должны получить приветствие
2. **Отправьте** `/help` — список команд
3. **Отправьте** `/track UK-2025-0001` — статус заказа
4. **Привяжите аккаунт**: Профиль → «Привязать Telegram» → код → `/link КОД`
5. **Проверьте канал** — туда должны прийти уведомления о новых заказах/лидах/тикетах
6. **Задайте вопрос без команды** («как оплатить заказ?») — ответ по базе знаний (RAG)
7. **Админ-команды** (только для ID из TELEGRAM_ADMIN_CHAT_IDS):
   - `/stats` — статистика платформы
   - `/health` — статус сервисов
   - `/broadcast Привет!` — сообщение в канал

---

## 📨 Типы уведомлений в канал

### 🛒 Новый заказ
```
🛒 Новый заказ UK-2025-0234

Клиент: Анна Соколова
Сумма: 3 500 ₽
Кондитер: Сладкая уездная
Оплата: card
Доставка: 15.08.2026

Состав:
  • Торт «Праздничный» ×1 — 3 500 ₽
```

### 📞 Новый лид
```
📞 Новый лид

Имя: Михаил Петров
Компания: ООО «Праздник»
Email: mikhail@prazdnik.ru
Телефон: +7 999 123-45-67
Источник: b2b_inquiry
Бюджет: 50 000 ₽
Потребность: Торты для корпоратива на 100 человек

🔗 Открыть
```

### 🎫 Новый тикет
```
🔴 Новый тикет T-1024

Клиент: Ольга Морозова
Тема: Не пришёл заказ
Приоритет: high
Категория: Проблема с заказом
Заказ: UK-2025-0234

🔗 Открыть
```

### 💳 Оплата получена
```
💳 Оплата получена — UK-2025-0234

Сумма: 3 500 ₽
Клиент: Анна Соколова
Метод: card
```

### 👤 Новая регистрация
```
👤 Новая регистрация

Имя: Елена Иванова
Email: elena@example.ru
Роль: CUSTOMER
```

### ❌ Ошибка приложения
```
❌ Ошибка в приложении

Ошибка: PrismaClientInitializationError
Контекст: /api/orders POST
URL: https://conditera.ru/api/orders
```

---

## 🔧 Команды бота — подробно

### Для всех пользователей

| Команда | Описание | Пример |
|---------|----------|--------|
| `/start` | Приветствие + список команд | `/start` |
| `/help` | Подробный список команд | `/help` |
| `/catalog` | Ссылка на каталог | `/catalog` |
| `/orders` | Последние 3 заказа (нужна привязка) | `/orders` |
| `/track <номер>` | Отследить заказ | `/track UK-2025-0234` |
| `/support` | Контакты поддержки | `/support` |
| `/contacts` | Контакты кондитеров | `/contacts` |
| `/link <КОД>` | Привязать аккаунт (код из профиля, 8 симв., 30 мин) | `/link A2B4C6D8` |
| `/unlink` | Отвязать аккаунт от Telegram | `/unlink` |
| свободный текст | Вопрос о платформе → RAG по базе знаний | `как оплатить заказ?` |

### Только для админов (TELEGRAM_ADMIN_CHAT_IDS)

| Команда | Описание | Пример |
|---------|----------|--------|
| `/stats` | Статистика платформы (users, orders, products, tickets) | `/stats` |
| `/health` | Статус сервисов (web, meilisearch) | `/health` |
| `/broadcast <текст>` | Отправить сообщение в канал | `/broadcast Акция! Скидка 20%` |

---

## 🔒 Безопасность

- **Secret token**: роут `/api/telegram/webhook` сверяет заголовок
  `X-Telegram-Bot-Api-Secret-Token` с `TELEGRAM_WEBHOOK_SECRET` (timing-safe):
  несовпадение → 401; в production без валидного секрета → 503 (fail-closed);
  в dev без секрета — accept с warn. Long-polling воркер шлёт тот же заголовок.
- **CSRF exempt**: `/api/telegram/webhook` в `CSRF_EXEMPT_PATHS` (`src/proxy.ts`) —
  Telegram не отправляет CSRF-токен; компенсация — secret-заголовок выше.
- **Админ-команды** проверяются по `TELEGRAM_ADMIN_CHAT_IDS`
- **Бот-токен** хранится в `.env.local` / `.env.production` (не в коде; в логи
  poller печатает только `tokenSet: true`, не значение)

---

## 🛠️ Troubleshooting

### Бот не отвечает на команды
1. **Какой режим активен?** Long-polling воркер запущен?
   `curl http://127.0.0.1:3032/health` — должно быть `{"status":"running","tokenSet":true,...}`
2. Webhook-режим: проверьте установку — `curl https://api.telegram.org/bot<TOKEN>/getWebhookInfo`
3. Проверьте что `TELEGRAM_BOT_TOKEN` задан в `.env.local` (или экспортирован в env)
4. Проверьте логи: воркер печатает каждый апдейт (`update: #<id> message chat=<id> "<текст>"`),
   Next — `[telegram dev-dry-run]` (без токена ответы не отправляются, но логика работает)
5. Воркер пишет `webhook недоступен/отклонил update` — Next на `APP_URL` не отвечает;
   HTTP 401 в ответе = рассинхрон `TELEGRAM_WEBHOOK_SECRET` между env воркера и Next

### Уведомления не приходят в канал
1. Проверьте что `TELEGRAM_CHANNEL_ID` задан правильно
2. Проверьте что бот — администратор канала
3. Проверьте что бот может писать: отправьте тест через `/broadcast Тест`
4. Для приватных каналов: ID должен начинаться с `-100` (например `-1001234567890`)

### Админ-команды говорят «только для администраторов»
1. Проверьте что ваш chat ID добавлен в `TELEGRAM_ADMIN_CHAT_IDS`
2. ID должен быть без минуса (например `123456789`, не `-123456789`)
3. Узнать свой ID: напишите боту @userinfobot

### Webhook не работает (404 / 500)
1. Проверьте что домен `conditera.ru` доступен
2. Проверьте что Caddy проксирует `/api/telegram/webhook` на web:3000
3. Проверьте логи: `docker compose logs web | grep webhook`
4. Альтернатива без публичного URL: запустите long-polling воркер (Режим A выше) —
   он не требует TLS/домена и работает за NAT

---

## 📞 Контакты бота

После настройки бот будет доступен по username, который вы указали в BotFather (например `@conditera_bot`).

Ссылка для приглашения: `https://t.me/conditera_bot`

---

## 🔗 Привязка профиля пользователя к боту (per-user уведомления)

Миграция 0096 (`telegram_user_links`, `telegram_link_codes`) связывает профиль
сайта с chat_id бота. С 2026-12 уведомления о заказах (`deliverTelegram`,
`src/lib/notifications.ts`) идут в личку Telegram привязанным пользователям.

### Как пользователь привязывает аккаунт

1. Сайт → Профиль → карточка **«Telegram»** («Привязать Telegram», компонент
   `telegram-link-card.tsx`) → кнопка выдаёт одноразовый код (8 символов,
   30 минут; старые коды инвалидируются).
2. В боте: `/link КОД` → бот связывает chat_id с профилем (`redeemLinkCode`).
3. Отвязка: `/unlink` в боте.
4. Проверка статуса: `GET /api/telegram/link-code` (своя сессия).

### Расписание публикаций канала (auto-post)

`POST /api/channel/auto-post` (auth: X-Cron-Secret или админ) публикует
одобренные посты в Telegram-канал. Расписание ведёт мини-сервис
**cron-runner** (порт 3031):

```
bun run dev   # в mini-services/cron-runner (или bash scripts/start-network.sh)
curl http://127.0.0.1:3031/health
```

- Реестр задач: `mini-services/cron-runner/cron-registry.json`
  (`channel-auto-post` — каждые 30 минут; добавление задач — правкой реестра,
  `bun --hot` подхватывает).
- Production-эквивалент (host-crontab, тот же контракт):
  `*/30 * * * * curl -fsS -X POST -H "X-Cron-Secret: $CRON_SECRET" https://conditera.ru/api/channel/auto-post`
- Идемпотентно: уже опубликованные посты (telegram_message_id) повторно не
  отправляются.

### Mini App: подпись initData обязательна

`/api/telegram/webapp` проверяет HMAC-подпись initData
(`validateTelegramInitData`, `src/lib/telegram-webapp.ts`): в production без
`TELEGRAM_BOT_TOKEN` или с битой подписью/старше 24 ч — пользователь считается
гостем (fail-closed). В dev без токена — мягкий разбор с warn.
