#!/bin/bash
awk "/^[[:space:]]*- NEXT_PUBLIC_SUPABASE_ANON_KEY=/,/^[[:space:]]*- /" "C:/Conditera.ru/docker-compose.yml"
echo "=== Full web service env ==="
awker="/conditera-web/{found=1} found&&/environment:/{print; getline; while($0 ~ /^[[:space:]]*-/) {print; getline} found=0}" "C:/Conditera.ru/docker-compose.yml"
