#!/usr/bin/env bash
set -e

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SERVER_DIR="$PROJECT_DIR/mini-services/chat-server"
# Секреты живут в .env.local (создаётся db:setup): BOT_SECRET, CHAT_AI_FALLBACK,
# JWT_SECRET и т.д. Корневой .env содержит только DATABASE_URL — экспортируем
# ОБА файла: сначала .env, затем .env.local перекрывает (без перезаписи уже
# выставленных переменных процесса — явное окружение имеет приоритет).
ENV_PRIMARY="$PROJECT_DIR/.env"
ENV_OVERRIDE="$PROJECT_DIR/.env.local"

GREEN='\033'
RED='\033'
YELLOW='\033'
NC='\033'

echo -e "${YELLOW}💬 Запуск Socket.IO чат-сервера${NC}\n"

if [ ! -f "$SERVER_DIR/index.ts" ]; then
  echo -e "${RED}❌ Не найден: $SERVER_DIR/index.ts${NC}"
  exit 1
fi

# Экспорт только значимых строк KEY=VALUE; не перезаписываем уже заданные переменные
export_env_file() {
  local file="$1"
  [ -f "$file" ] || return 0
  while IFS='=' read -r key value; do
    [ -z "$key" ] && continue
    case "$key" in \#*) continue ;; esac
    [ -z "$value" ] && continue
    if [ -z "${!key+x}" ]; then
      export "$key=$value"
    fi
  done < <(grep -E '^[A-Za-z_][A-Za-z0-9_]*=' "$file" | grep -v '^[[:space:]]*#')
}
export_env_file "$ENV_PRIMARY"
export_env_file "$ENV_OVERRIDE"

# AI-fallback чата (POST /api/chat/ai-reply → RAG + LLM): по умолчанию включён в dev
export CHAT_AI_FALLBACK="${CHAT_AI_FALLBACK:-1}"
export CHAT_PORT="${CHAT_PORT:-3030}"

echo -e "${GREEN}✅ Порт: $CHAT_PORT${NC}"
if [ -n "${BOT_SECRET:-}" ]; then
  echo -e "${GREEN}✅ BOT_SECRET: найден (AI-fallback + персистенция бота активны)${NC}"
else
  echo -e "${YELLOW}⚠️ BOT_SECRET не задан — бот-ответы не персистятся, AI-fallback вернёт 401/503${NC}"
fi
echo -e "${YELLOW}🚀 Запуск...${NC}\n"

cd "$SERVER_DIR"
exec bun --hot index.ts
