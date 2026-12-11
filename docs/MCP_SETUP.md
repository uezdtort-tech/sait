# MCP: организация доступа Supabase для агентов и автоматизации

## Что организовано

В репозитории размещён стандартный конфиг MCP-серверов `.mcp.json` (корень проекта).
Сервер — официальный `@supabase/mcp-server-supabase` (проверена версия **0.21.0**),
запускается как локальный процесс по протоколу MCP (protocol version `2024-11-05`).

## Режимы запуска

| Режим | Команда | Назначение |
|---|---|---|
| **stdio** (по умолчанию в `.mcp.json`) | `npx -y @supabase/mcp-server-supabase@latest --read-only` | Подключение IDE/агентов (Claude Code, Cursor и совместимые) |
| **HTTP** (общий эндпоинт) | `SUPABASE_ACCESS_TOKEN=... npx -y @supabase/mcp-server-supabase@latest --http --port 3111` | Автоматизация: `POST /mcp` с заголовком `Authorization: Bearer <PAT>` |

## Секреты

- Личный access-токен Supabase (PAT) создаётся в дашборде:
  `https://supabase.com/dashboard/account/tokens` (формат `sbp_pat_...`).
- Токен **не коммитится**. Шаблон — `.env.mcp.example`; реальные значения —
  в `.env.mcp` (добавлен в `.gitignore`, паттерн `/.env.mcp`).
- В `.mcp.json` токен передаётся через подстановку `${SUPABASE_ACCESS_TOKEN}`.

```bash
cp .env.mcp.example .env.mcp   # затем подставить PAT
```

## Безопасность

- Конфиг запускает сервер с флагом `--read-only` — мутации (execute_sql на запись,
  миграции) блокируются на уровне сервера. Это осознанный дефолт для платформы с
  денежными потоками (escrow/ledger-инварианты 0100–0104).
- Разовый перевод в режим записи выполняется локальным переопределением аргументов
  (убрать `--read-only`); в репозиторий такой конфиг не коммитить.
- Опциональная жёсткая привязка к проекту — флаг `--project-ref <ref>` (см. шаблон
  переменной `SUPABASE_PROJECT_REF`).

## Инструменты сервера (23, версия 0.21.0)

`search_docs`, `list_organizations`, `get_organization`, `list_projects`,
`get_project`, `get_cost`, `confirm_cost`, `list_tables`, `list_extensions`,
`list_migrations`, `execute_sql`, `query_logs`, `get_issues`, `get_advisors`,
`get_project_url`, `get_publishable_keys`, `generate_typescript_types`,
`list_edge_functions`, `get_edge_function`, `list_branches`, `list_notebooks`,
`get_notebook`, `run_notebook`.

## Проверка запускаемости (smoke-тест, 2026-12-10)

Выполнено в песочнице (bun, node) с dummy-токеном — проверяется именно
запускаемость и говороспособность сервера, а не доступ к API:

1. **stdio**: handshake `initialize` → `serverInfo {name: supabase, version: 0.21.0}`,
   протокол `2024-11-05`; `tools/list` → 23 инструмента. PASS.
2. **HTTP**: сервер слушает `http://127.0.0.1:3111/mcp`; без Bearer — `401
   {"error":"missing bearer token"}`; с Bearer (dummy) — `200`, корректный ответ
   `initialize` с `capabilities.tools`. PASS.

Реальные вызовы инструментов (`execute_sql` и т.д.) требуют **реальный PAT**
пользователя — без него сервер стартует, но Management API вернёт 401.

## Ограничения

- MCP-сервер работает через Supabase **Management API** (облако). Self-hosted
  single-container POC (docker-compose.supabase-single-container.yml) Management API
  не реализует — для него прямые взаимодействия остаются через pg/PostgREST.
  Флаг `--api-url` пригодится только при появлении совместимого прокси.
- **Статус 2026-12-12**: конфиг `.mcp.json` очищен от облачного сервера
  `@supabase/mcp-server-supabase` (его целевой эндпоинт — `https://api.supabase.com`,
  Management API облака). По ТЗ Supabase разворачивается локально в полном
  объёме (docker-compose.supabase.yml, включая PG), облачных ссылок в
  рантайме быть не должно; `mcpServers` пуст. История настройки сохранена
  ниже и в `.env.mcp.example`; при появлении self-hosted-совместимого
  прокси вернуть запись с `--api-url`.
- Песочница периодически пересоздаётся: после восстановления достаточно
  `bun install` и наличия `.env.mcp` (он вне git — держите копию вне песочницы).
