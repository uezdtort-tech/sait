# AI-помощник в чате — настройка и эксплуатация

> Инструкция для агента/разработчика: как устроен и как настроить AI-помощника
> чата «Уездный помощник» (FAQ-бот + LLM-fallback), как включить, как
> тестировать и диагностировать. n8n-автоматизация описана отдельно:
> `docs/N8N_AUTOMATION.md`.

---

## 1. Архитектура

```
Браузер (chat-widget.tsx)
   │  socket.io  /socket.io/?XTransformPort=3030  (JWT из /api/auth/session)
   ▼
chat-server (mini-services/chat-server, :3030, bun --hot)
   │
   ├─ сообщение пользователя → handleAutoReply()
   │     ├─ /^оператор|поддержк|человек/  → эскалация («передал оператору»)
   │     ├─ matchFaq() (9 статических тем) → мгновенный FAQ-ответ + quick-replies
   │     └─ промах FAQ и CHAT_AI_FALLBACK=1
   │            ├─ emit typing:start («Уездный помощник» печатает…)
   │            ├─ POST /api/chat/ai-reply  (заголовок x-bot-secret)
   │            │     └─ src/lib/llm.ts → chatComplete()
   │            │           └─ AI_PROVIDER_ORDER: Ollama → z-ai-web-dev-sdk
   │            ├─ успех → bot-сообщение с AI-ответом (botKind="faq",
   │            │            персистентность через /api/chat/rooms/{id}/bot-message)
   │            └─ сбой (таймаут 20с / не-200 / пусто) → штатный fallback
   │                 «🤔 Я не уверен…» + quick-replies (путь не ломается)
   ▼
Комната «Поддержка» (сообщения бота персистентны, дедуп по id)
```

Ключевые компоненты:

| Компонент | Файл | Роль |
|---|---|---|
| FAQ-топики + AI-фоллбэк | `mini-services/chat-server/index.ts` | матчер, typing, вызов LLM |
| AI-роут (server-to-server) | `src/app/api/chat/ai-reply/route.ts` | гвард x-bot-secret, rate-limit, системный промпт |
| Единая точка LLM | `src/lib/llm.ts` → `chatComplete()` | провайдеры Ollama/z-ai, fail-safe |
| Конфиг провайдеров | `src/lib/ai-config.ts` | env-параметры, дефолты |
| Персистенция bot-сообщений | `src/app/api/chat/rooms/[id]/bot-message/route.ts` | история переживёт рестарт |
| Сессия/handshake | `src/app/api/auth/session/route.ts` | cookie cd_session **и** Bearer (для chat-server) |

Регламент: FAQ-ответы приоритетнее AI (мгновенно, без токенов); AI отвечает
только при промахе матчера; эскалация на оператора — всегда до AI.

---

## 2. Переменные окружения

### Включение AI-fallback (chat-server)

| Переменная | Где | Дефолт | Смысл |
|---|---|---|---|
| `CHAT_AI_FALLBACK` | env chat-сервиса | пусто (выкл) | `1` — включить LLM-fallback при промахе FAQ |
| `BOT_SECRET` | env chat-сервиса **и** web | — | секрет server-to-server; должен совпадать с обеих сторон |
| `NEXT_API_URL` | env chat-сервиса | `http://web:3000` (prod) / `http://127.0.0.1:3000` (dev) | адрес Next API |

### Провайдеры LLM (web-контейнер, `src/lib/ai-config.ts`)

| Переменная | Дефолт | Смысл |
|---|---|---|
| `AI_PROVIDER_ORDER` | `ollama,zai` | порядок провайдеров: `ollama`, `zai` |
| `OLLAMA_BASE_URL` | не задан | напр. `http://ollama:11434` (docker-сеть); не задан → провайдер пропускается |
| `OLLAMA_MODEL` | `llama3.2` | модель Ollama |
| `OLLAMA_TIMEOUT_MS` | `30000` | таймаут запроса к Ollama |
| `AI_ZAI_MODEL` | `glm-4` | метка платформенной модели (фактическая — на стороне SDK) |
| `AI_TEMPERATURE` | `0.6` | 0..2 |
| `AI_MAX_TOKENS` | не задан | лимит токенов ответа |

Самопроверка провайдеров не нужна: если ни один не доступен,
`/api/chat/ai-reply` вернёт 503 `{reply:null}` и чат покажет штатный
fallback-ответ FAQ-бота.

### Локальная разработка (песочница)

`.env` / `.env.local` содержат `BOT_SECRET` и `CHAT_AI_FALLBACK=1`.
chat-server запускается с секретами из `.env` **и** `.env.local`
(`scripts/dev-start.sh`, блок `start_chat_server`; приоритет у `.env.local` —
тот же файл, из которого Next берёт JWT_SECRET/BOT_SECRET).

---

## 3. Как включить (прод)

1. Сгенерировать/проверить `BOT_SECRET` (одинаков в web и chat):
   `scripts/gen-prod-secrets.sh` уже создаёт его в `.env.production.generated`.
2. В `.env` прод-хоста: `CHAT_AI_FALLBACK=1`.
3. Выбрать провайдера:
   - **Self-hosted (рекомендуется для прода)**: поднять Ollama
     (`docker-compose.dev.yml` содержит профиль; в проде — свой сервис),
     указать `OLLAMA_BASE_URL=http://ollama:11434`, модель `OLLAMA_MODEL`.
     Тогда `AI_PROVIDER_ORDER=ollama,zai` — z-ai остаётся запасным.
   - **Только платформенный z-ai-web-dev-sdk**: работает из коробки, если SDK
     аутентифицирован в окружении web-контейнера; указывать ничего не нужно.
4. `docker compose up -d web chat-service` (chat подхватит env).
5. Проверка (см. §5).

Если AI не нужен — не задавать `CHAT_AI_FALLBACK`: чат работает как раньше
(FAQ + эскалация).

---

## 4. Безопасность

- `/api/chat/ai-reply` закрыт гвардом `x-bot-secret` (constant-time сравнение,
  как в `/api/webhooks/n8n`). Без секрета — 401; публичного доступа к LLM нет.
- Rate limit в роуте: 10 запросов/мин на комнату + 60/мин глобально
  (in-memory; анти-зацикливание и анти-абуз).
- Ограничение длины вопроса: 1000 символов (обрезка на chat-server, проверка
  на web).
- CSRF-proxy (`src/proxy.ts`) не блокирует вызов: server-to-server запрос без
  cookies/bearer не попадает под CSRF-политику.
- Системный промпт фиксирует факты платформы (оплата/эскроу/доставка/лояльность)
  и запрещает выдумывать статусы заказов и цены.
- Персистенция bot-сообщений идёт тем же `BOT_SECRET` через
  `/api/chat/rooms/{id}/bot-message` — отдельный канал не нужен.

---

## 5. Как тестировать

### Smoke через curl (server-to-server)

```bash
S=$(grep -E '^BOT_SECRET=' .env.local | cut -d= -f2 | tr -d '"')
# AI-ответ (LLM доступен):
curl -s --noproxy '*' -X POST http://localhost:3000/api/chat/ai-reply \
  -H "Content-Type: application/json" -H "x-bot-secret: $S" \
  -d '{"message":"Какие начинки подойдут для детского праздника?","roomId":"test"}'
# Ожидаем: {"reply":"…","provider":"zai"} или {"reply":"…","provider":"ollama"}
# Гвард: без заголовка → 401; с пустым BOT_SECRET на web → 503.
```

### Браузером (золотой путь)

1. Логин `customer@demo.ru` / `Demo123!` (демо-сид) → открыть чат (кнопка «Чат»).
2. Индикатор «● онлайн (real-time)» — socket подключён.
3. FAQ-попадание: «способы оплаты» → мгновенный шаблонный ответ.
4. FAQ-промах (AI): «Какие начинки в тренде для свадебных ярусов и что
   посоветуете для жары?» → «Уездный помощник печатает…» (5–20с) → AI-ответ.
5. Эскалация: «оператор» → сообщение о передаче оператору (без LLM).

### Диагностика AI-стека

- `GET /api/ai-assistant/diagnostics` — статус провайдеров/конфига.
- `GET /api/ai/config` (admin) — эффективные значения AI-переменных.
- Логи: web — `[llm]`, chat — `.zscripts/chat-server.log` (или docker logs conditera-chat).

---

## 6. Troubleshooting

| Симптом | Причина | Лечение |
|---|---|---|
| «● офлайн — сообщения локальные» | socket handshake отклонён; исторический регресс: `/api/auth/session` не принимал Bearer — исправлено (ветка 0 в route.ts) | проверить `GET /api/auth/session -H "Authorization: Bearer <token>"`; секреты JWT_SECRET у web и chat должны совпадать |
| `auth: unauthorized` в handshake | chat-server валидирует Bearer через session-эндпоинт; user.id ≠ payload.userId | тот же JWT_SECRET у web/chat; проверить /proc env, если сервисы стартовали с разными env-файлами |
| AI-ответ не приходит, всегда «🤔 Я не уверен…» | `CHAT_AI_FALLBACK` не `1`; BOT_SECRET не задан/разный; оба провайдера недоступны (503) | env chat-сервиса; curl-тест из §5; диагностика провайдеров |
| 401 в curl-тесте | неверный секрет | брать `BOT_SECRET` из того же файла, что читает web (приоритет `.env.local`) |
| 429 rate-limited | >10/мин в комнате или >60/мин глобально | подождать окно; лимиты в route.ts |
| Ответ Ollama пустой/ошибка | OLLAMA_BASE_URL недоступен | llm.ts автоматически уходит в следующий провайдер по AI_PROVIDER_ORDER |

---

## 7. Связанные подсистемы AI (не путать)

- **AI-виджет** (`src/components/ai/ai-assistant-widget.tsx` →
  `POST /api/ai-assistant/chat`) — отдельная кнопка-ассистент с диалогами
  `ai_assistant_conversations` и логами `ai_assistant_logs`; не тот же путь,
  что чат (§1). Rate limit 20/мин/пользователь.
- **AI-поиск/фото/описания** (`/api/ai/*`, `/api/visual-search`,
  `/api/products/ai-*`) — товарные AI-фичи, к чату отношения не имеют.
- **n8n AI-воркфлоу** (23/24/25: onboarding, модерация начинок, умный поиск) —
  работают через Ollama напрямую (`OLLAMA_HOST`, `LLM_MODEL`), см.
  `docs/N8N_AUTOMATION.md`.
