# MCP: локальный сервер `conditera-local-mcp` для Supabase-стека

## Что это

`conditera-local-mcp` — **локальный** MCP-сервер (JSON-RPC 2.0 поверх HTTP), написанный на
Bun и живущий в `mini-services/mcp-server/`. Он работает **исключительно** с локальным
Supabase-стеком проекта CONDITERA:

- **embedded PostgreSQL** — тот же инстанс, что и у приложения: `DATABASE_URL`
  из корневого `.env` (→ `127.0.0.1:54329`, база `conditera`);
- **локальные файлы миграций** — `supabase/migrations/*.sql` из репозитория.

Гарантии (зафиксированы в коде и проверены):

- **НОЛЬ обращений в облако** `supabase.com` — нет Management API, нет PAT,
  нет `SUPABASE_ACCESS_TOKEN`, нет npm-пакетов `@supabase/mcp-server-*`;
- единственный сетевой запрос сервера — `app_health` на `http://127.0.0.1:3000`
  (переопределение `APP_HEALTH_URL` принимается только для localhost-адресов);
- все инструменты **read-only**: SQL исполняется в транзакции `READ ONLY`,
  DML/DDL-ключевые слова отклоняются, имена таблиц валидируются по `information_schema`.

Старая облачная обвязка (`docker-compose.mcp*.yml`, `Dockerfile.mcp*`,
`.env.mcp.example`, `mcp-proxy.js`, `mcp-postgres-server.js`) удалена из репозитория.

## Запуск

```bash
cd /home/z/my-project/mini-services/mcp-server
bun install                        # один раз (зависимость: pg)
set -a && source ../../.env && set +a   # DATABASE_URL из корневого .env
bun run start                      # или: bun run dev (--hot, для разработки)
```

- Порт: `MCP_PORT` (по умолчанию **3111**), адрес: `MCP_HOST` (по умолчанию `127.0.0.1`).
- Эндпоинт: `POST http://localhost:3111/mcp` (JSON-RPC 2.0).
- Без `DATABASE_URL` сервер завершается с понятной ошибкой — облачного фолбэка нет по дизайну.
- Фоновый запуск: `nohup bun run dev > /tmp/mcp-server.log 2>&1 &`

Стартовый лог:

```
MCP conditera-local-mcp listening on :3111, tools: 10, DATABASE_URL is set: true
[mcp] Postgres probe OK (embedded PG via DATABASE_URL)
```

## Протокол

- `protocolVersion`: **`2024-11-05`**, `serverInfo`: `{name: "conditera-local-mcp", version: "1.0.0"}`,
  `capabilities`: `{tools: {}}`.
- `POST /mcp` — JSON-RPC 2.0: `initialize`, `notifications/initialized` (→ 202, без тела),
  `tools/list`, `tools/call`, `ping`.
- `GET /mcp` → **405** с JSON-подсказкой.
- Ошибки инструментов возвращаются в формате MCP: `result.isError: true` +
  `content[0].text` с сообщением (протокол не роняется).

### Примеры JSON-RPC (curl)

```bash
MCP=http://localhost:3111/mcp

# initialize
curl -s -X POST $MCP -H 'Content-Type: application/json' -d '{
  "jsonrpc":"2.0","id":1,"method":"initialize",
  "params":{"protocolVersion":"2024-11-05","capabilities":{},
            "clientInfo":{"name":"curl","version":"1.0.0"}}}'

# notifications/initialized  (HTTP 202, пустое тело)
curl -s -o /dev/null -w "%{http_code}\n" -X POST $MCP -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","method":"notifications/initialized"}'

# tools/list
curl -s -X POST $MCP -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}'

# tools/call: db_status
curl -s -X POST $MCP -H 'Content-Type: application/json' -d '{
  "jsonrpc":"2.0","id":3,"method":"tools/call",
  "params":{"name":"db_status","arguments":{}}}'

# tools/call: run_select_sql
curl -s -X POST $MCP -H 'Content-Type: application/json' -d '{
  "jsonrpc":"2.0","id":4,"method":"tools/call",
  "params":{"name":"run_select_sql","arguments":{"sql":"SELECT count(*) FROM profiles"}}}'

# tools/call: попытка DELETE — будет отказ (isError: true)
curl -s -X POST $MCP -H 'Content-Type: application/json' -d '{
  "jsonrpc":"2.0","id":5,"method":"tools/call",
  "params":{"name":"run_select_sql","arguments":{"sql":"DELETE FROM profiles"}}}'
```

## Инструменты (10)

| # | Инструмент | Аргументы | Что делает |
|---|---|---|---|
| 1 | `db_status` | — | `version()`, `current_database()`, `current_user`, `pg_postmaster_start_time()` |
| 2 | `list_public_tables` | — | Таблицы `public`: имя, примерное число строк (`pg_class.reltuples`, `-1` = не анализировалась), размер (`pg_total_relation_size`), число колонок |
| 3 | `describe_table` | `table` (например `profiles` или `public.profiles`) | Колонки (типы, nullable, default), PK, FK — из `information_schema` |
| 4 | `run_select_sql` | `sql` | Один `SELECT`/`WITH` в транзакции `READ ONLY`; запрет `insert/update/delete/drop/alter/create/grant/truncate` и `;`; нет `LIMIT` → оборачивается в `SELECT * FROM (...) q LIMIT 200`; лимиты: 200 строк / 50KB payload |
| 5 | `count_rows` | `table`, `where?` | `count(*)` с валидацией имени по `information_schema` (защита от инъекции); `where` — ограниченный алфавит, без `;` и комментариев |
| 6 | `list_migrations` | — | Журнал `public.schema_migrations` (`filename`, `applied_at`); нет таблицы → внятная ошибка |
| 7 | `migration_status` | — | Сверка `supabase/migrations/*.sql` с журналом → `{files, applied, unapplied[]}` |
| 8 | `list_storage_objects` | `bucket?` | `SELECT bucket_id, name FROM storage.objects LIMIT 100`; нет схемы `storage` → внятная ошибка |
| 9 | `integration_env_status` | — | Какие из `SMTP_HOST`, `SMTP_PORT`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID`, `N8N_BASE_URL`, `OLLAMA_BASE_URL`, `AI_PROVIDER_ORDER`, `MEILISEARCH_HOST`, `REDIS_URL` заданы — **только true/false, значения не отдаются** (проверяются `process.env` + `.env.local`/`.env` репозитория) |
| 10 | `app_health` | — | `GET http://127.0.0.1:3000/api/health/live` → `{status_code, ok}`; единственный сетевой вызов, всегда localhost |

Каждый инструмент в `tools/list` содержит `name`, `description` и `inputSchema` (JSON Schema).

## Интеграция с `.mcp.json`

В корне репозитория `.mcp.json` уже указывает на локальный сервер:

```json
{
  "mcpServers": {
    "supabase": {
      "type": "http",
      "url": "http://localhost:3111/mcp"
    }
  }
}
```

IDE/агенты (Claude Code, Cursor и совместимые), читающие `.mcp.json`, подключаются
к `http://localhost:3111/mcp` по HTTP-транспорту MCP — предварительный `initialize`
и `notifications/initialized` они выполняют сами. Никаких токенов в конфиге нет.

## Безопасность

- **Read-only по построению**: `run_select_sql` исполняется в `BEGIN TRANSACTION READ ONLY`
  (даже при обходе blacklist ключевая запись упрётся в Postgres); остальные инструменты —
  только `information_schema`/`pg_catalog`/`SELECT`.
- **Валидация входа**: имена таблиц/бакетов — строго identifier-charset и только при наличии
  в `information_schema.tables`; SQL — один стейтмент, без `;`, без комментариев,
  без DML/DDL-ключевых слов; `where` — ограниченный алфавит.
- **Локальность**: сервер слушает `127.0.0.1`; единственный `fetch` — на
  `127.0.0.1:3000`; не-localhost `APP_HEALTH_URL` игнорируется с предупреждением.
- **Секреты**: единственная переменная окружения — `DATABASE_URL` (берётся из корневого
  `.env`, в коде не логируется); `integration_env_status` возвращает только булевы флаги.
- Это осознанный дефолт для платформы с денежными потоками (escrow/ledger-инварианты
  0100–0104): mutations через MCP не существуют как возможность, а не «отключены флагом».
