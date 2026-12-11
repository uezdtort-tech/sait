#!/bin/sh
set -e

export PGHOST=conditera-db
export PGPORT=5432
export PGUSER=conditera
export PGPASSWORD="${PGPASSWORD}"
export PGDATABASE=conditera

npx -y @microsoft/postgres-mcp@latest --http --port 3111 --host 0.0.0.0