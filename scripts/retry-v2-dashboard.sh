#!/bin/bash
# Цикл: поднять сервер → открыть / → «Кабинет кондитера» → проверить рендер v2
for attempt in 1 2 3 4 5 6; do
  echo "=== attempt $attempt ==="
  /home/z/my-project/scripts/ensure-dev.sh http://localhost:3000/ >/dev/null 2>&1
  agent-browser open "http://localhost:3000/" >/dev/null 2>&1
  sleep 8
  agent-browser find text "Кабинет кондитера" click >/dev/null 2>&1
  sleep 12
  found=$(agent-browser snapshot -i -c 2>/dev/null | grep -cE "Создать товар|Обзор")
  echo "matches: $found"
  [ "$found" -gt 0 ] && echo "SUCCESS" && exit 0
done
echo "FAILED after 6 attempts"
