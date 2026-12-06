#!/usr/bin/env bash
# ============================================================================
# sandbox-recover.sh — восстановление рантайма Conditera после стираний
# песочницы (периодически сбрасываются .pgdata, logs/, node_modules).
#
# Что делает:
#   1. Проверяет/создаёт каталоги журналов (logs/, logs/agent).
#   2. Проверяет доступность PostgreSQL :54329 и наличие СХЕМЫ (не только
#      коннект): проба — таблицы knowledge_base + profiles (миграция 0096).
#      SELECT 1 не доказывает схему — кластер может быть поднят, но пустым.
#   3. Если схема отсутствует — запускает `npm run db:setup` (ОСНОВНОЙ режим:
#      схема + миграции + seed; в watch-скриптах это запрещено — только здесь).
#   4. Итоговая сводка для журнала.
#
# Использование: bash scripts/sandbox-recover.sh
# (безопасно запускать повторно: db:setup идемпотентен)
# ============================================================================
set -u
PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_DIR"

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'

echo "[sandbox-recover] старт: $(date -u +%Y-%m-%dT%H:%M:%SZ)"

# --- 1. Каталоги журналов ---------------------------------------------------
mkdir -p logs/agent
echo "[sandbox-recover] logs/ logs/agent — ок"

# --- 2. Проба БД: доступность + схема (одна попытка, один вывод) ------------
PROBE="$(node - <<'EOF'
const fs = require('fs');
let url = '';
try { url = (fs.readFileSync('.env','utf8').match(/^DATABASE_URL=(.*)$/m)||[])[1]||''; } catch {}
url = (url || 'postgresql://postgres@127.0.0.1:54329/conditera').trim();
const { Client } = require('pg');
(async () => {
  const c = new Client({ connectionString: url, connectionTimeoutMillis: 5000 });
  try {
    await c.connect();
    await c.query('SELECT 1');
    process.stdout.write('DB_UP=1 ');
    const t = await c.query(
      "SELECT to_regclass('public.knowledge_base') AS kb, to_regclass('public.profiles') AS pf"
    );
    const kb = t.rows[0] && t.rows[0].kb;
    const pf = t.rows[0] && t.rows[0].pf;
    let out = kb && pf ? 'SCHEMA_OK=1' : 'SCHEMA_OK=0';
    if (kb) {
      const n = await c.query('SELECT count(*)::int AS n FROM knowledge_base');
      out += ' KB_ROWS=' + n.rows[0].n;
    }
    process.stdout.write(out);
  } catch (e) {
    process.stdout.write('DB_UP=0 SCHEMA_ERR=' + (e.message || e));
  } finally { await c.end().catch(() => {}); }
})();
EOF
)"
echo "[sandbox-recover] проба: $PROBE"

DB_UP="$(echo "$PROBE" | grep -o 'DB_UP=[01]' | cut -d= -f2)"

# --- 3. Восстановление схемы при необходимости ------------------------------
case "$PROBE" in
  *"SCHEMA_OK=1"*)
    echo -e "${GREEN}[sandbox-recover] схема на месте (knowledge_base + profiles)${NC}"
    ;;
  *"SCHEMA_OK=0"*)
    echo -e "${YELLOW}[sandbox-recover] БД поднята, но схема пустая → db:setup${NC}"
    npm run db:setup || { echo -e "${RED}[sandbox-recover] db:setup упал${NC}"; exit 1; }
    ;;
  *)
    echo -e "${RED}[sandbox-recover] PostgreSQL недоступен (:54329).${NC}"
    echo "  Причина: кластер стёрт песочницей и не поднят, либо хост спит."
    echo "  Действия оператора: поднять кластер (scripts/db/runtime.mjs start или"
    echo "  init-db.sh), затем повторить bash scripts/sandbox-recover.sh"
    echo "[sandbox-recover] итог: DB_UP=${DB_UP:-0} — требуется оператор"
    exit 2
    ;;
esac

echo -e "${GREEN}[sandbox-recover] завершено успешно${NC}"
