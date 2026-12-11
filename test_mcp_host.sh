#!/bin/bash
set -e

CONTAINER_ID=$(docker run -d --rm node:20-alpine sh -c "npx -y @supabase/mcp-server-supabase@latest --http --port 3111 --host 0.0.0.0")

echo "MCP container started: $CONTAINER_ID"
sleep 4

# Остановка контейнера по корректному ID
docker kill "$CONTAINER_ID" 2>/dev/null || true
docker rm "$CONTAINER_ID" 2>/dev/null || true

echo "Test complete"