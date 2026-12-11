#!/bin/bash
# Find pg_hba.conf
HBA=$(find /etc -name "pg_hba.conf" 2>/dev/null | head -1)
echo "Found hba_file: $HBA"
if [ -n "$HBA" ]; then
  # Replace scram-sha-256 with trust for local connections
  sed -i 's/scram-sha-256/trust/g' "$HBA"
  sed -i 's/peer/trust/g' "$HBA"
  echo "Modified pg_hba.conf"
  cat "$HBA" | head -30
fi
# Reload postgres
pg_ctl reload 2>&1 || true
