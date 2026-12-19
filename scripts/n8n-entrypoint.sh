#!/bin/sh
set -eu
USER_DIR="${N8N_USER_FOLDER:-/home/node/.n8n}"
PORT="${N8N_PORT:-5678}"
mkdir -p "$USER_DIR"
if [ "${DB_TYPE:-sqlite}" = "sqlite" ] && [ ! -s "$USER_DIR/database.sqlite" ]; then
  echo "[n8n-bootstrap] initializing empty n8n database"
  n8n start >/tmp/conditera-n8n-bootstrap.log 2>&1 &
  bootstrap_pid=$!
  ready=0
  attempt=0
  while [ "$attempt" -lt 90 ]; do
    if node -e "const http = require("http"); const req = http.get("http://127.0.0.1:" + process.env.PORT + "/healthz", r => { process.exit(r.statusCode === 200 ? 0 : 1) }); req.on("error", e => process.exit(1)); req.setTimeout(3000, () => { req.destroy(); process.exit(1) })" 2>/dev/null; then
      ready=1
      break
    fi
    if ! kill -0 "$bootstrap_pid" 2>/dev/null; then
      cat /tmp/conditera-n8n-bootstrap.log >&2 || true
      exit 1
    fi
    attempt=$((attempt + 1))
    sleep 2
  done
  if [ "$ready" -ne 1 ]; then
    kill -TERM "$bootstrap_pid" 2>/dev/null || true
    wait "$bootstrap_pid" 2>/dev/null || true
    cat /tmp/conditera-n8n-bootstrap.log >&2 || true
    echo "[n8n-bootstrap] database initialization timed out" >&2
    exit 1
  fi
  kill -TERM "$bootstrap_pid" 2>/dev/null || true
  wait "$bootstrap_pid" 2>/dev/null || true
fi
exec n8n start
