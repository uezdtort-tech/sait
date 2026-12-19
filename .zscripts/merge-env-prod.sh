#!/usr/bin/env bash
set -euo pipefail
cd C:/Conditera.ru/sait

replaced=0
while IFS= read -r line; do
  key="${line%%=*}"
  val="${line#*=}"
  if echo "$val" | grep -q "CHANGE_ME"; then
    genval=$(grep "^${key}=" .env.production.generated 2>/dev/null | head -1 | cut -d= -f2-)
    if [ -n "$genval" ]; then
      sed -i "s|^${key}=.*|${key}=${genval}|" .env.production
      echo "updated: $key"
      replaced=$((replaced + 1))
    fi
  fi
done < <(grep "CHANGE_ME" .env.production)

echo "--- merge complete: $replaced keys replaced ---"
