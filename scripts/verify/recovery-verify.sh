#!/usr/bin/env bash
# Живой тест восстановления доступа (Local Deployment Readiness, Этап 4)
set -u
cd /home/z/gate20
BASE=http://127.0.0.1:3000
PASS=0; FAIL=0
chk() { if [ "$1" = "0" ]; then echo "  ✓ $2"; PASS=$((PASS+1)); else echo "  ✗ $2 (получено: $3)"; FAIL=$((FAIL+1)); fi; }

# 1. Запрос reset (local-режим → токен в ответе)
R1=$(curl -s --max-time 30 -X POST $BASE/api/auth/reset-password -H "Content-Type: application/json" -d '{"email":"customer@demo.ru"}')
TOKEN=$(echo "$R1" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{console.log(JSON.parse(d).resetToken||'')}catch{console.log('')}})")
[ -n "$TOKEN" ]; chk $? "шаг 1: reset-токен выдан (local delivery)" "$R1"

# 2. Смена пароля по токену
R2=$(curl -s --max-time 30 -X POST $BASE/api/auth/reset-password/confirm -H "Content-Type: application/json" -d "{\"token\":\"$TOKEN\",\"password\":\"NewLocal123!\"}")
echo "$R2" | rg -q '"ok":true'; chk $? "шаг 2: пароль обновлён" "$R2"

# 3. Вход с новым паролем
CODE3=$(curl -s -o /dev/null -w "%{http_code}" --max-time 30 -X POST $BASE/api/auth/login -H "Content-Type: application/json" -d '{"email":"customer@demo.ru","password":"NewLocal123!"}')
[ "$CODE3" = "200" ]; chk $? "шаг 3: вход с новым паролем" "$CODE3"

# 4. Повторное использование токена → отказ
CODE4=$(curl -s -o /dev/null -w "%{http_code}" --max-time 30 -X POST $BASE/api/auth/reset-password/confirm -H "Content-Type: application/json" -d "{\"token\":\"$TOKEN\",\"password\":\"Hacker123!\"}")
[ "$CODE4" = "400" ]; chk $? "шаг 4: replay токена отклонён" "$CODE4"

# 5. Несуществующий email → тот же 200 (no enumeration)
CODE5=$(curl -s -o /dev/null -w "%{http_code}" --max-time 30 -X POST $BASE/api/auth/reset-password -H "Content-Type: application/json" -d '{"email":"nobody-unknown@demo.ru"}')
[ "$CODE5" = "200" ]; chk $? "шаг 5: нет user-enumeration (200 на неизвестный email)" "$CODE5"

# 6. Откат: пароль Demo123! (bcrypt) + чистка токенов
node scripts/restore-demo-password.mjs customer@demo.ru Demo123! > /dev/null 2>&1
chk $? "шаг 6: пароль демо восстановлен (сценарий очищен)" ""

# 7. Вход со старым паролем
CODE7=$(curl -s -o /dev/null -w "%{http_code}" --max-time 30 -X POST $BASE/api/auth/login -H "Content-Type: application/json" -d '{"email":"customer@demo.ru","password":"Demo123!"}')
[ "$CODE7" = "200" ]; chk $? "шаг 7: вход после восстановления демо-пароля" "$CODE7"

echo "RECOVERY-VERIFY: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" = "0" ]
