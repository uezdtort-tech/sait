#!/bin/sh
set -e

# Start MCP server on 127.0.0.1:3112 (internal only)
npx -y @supabase/mcp-server-supabase@latest --http --port 3112 &
MCP_PID=$!

# Wait for server to start
sleep 4

# Start TCP proxy from 0.0.0.0:3111 to 127.0.0.1:3112
node /mcp-proxy.js &

wait $MCP_PID
