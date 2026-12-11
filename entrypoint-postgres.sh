#!/bin/sh
set -e

# Connect to local conditera PostgreSQL database in Docker network
export DATABASE_URL="postgresql://conditera:${PGPASSWORD}@conditera-db:5432/conditera"

# Start MCP server on 0.0.0.0:3111
npx -y @supabase/mcp-server-postgres@latest --http --port 3111