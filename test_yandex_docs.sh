#!/bin/bash
echo "=== Check Yandex ID docs ==="
curl -s --max-time 15 -o /dev/null -w "Main page: %{http_code}\n" "https://yandex.ru/dev/id/doc/ru/" 2>&1
echo "Direct auth page:"
curl -s --max-time 15 -o /dev/null -w "Direct auth: %{http_code}\n" "https://yandex.ru/dev/id/doc/ru/direct_auth.html" 2>&1
echo "OAuth code page:"
curl -s --max-time 15 -o /dev/null -w "OAuth code: %{http_code}\n" "https://yandex.ru/dev/id/doc/ru/oauth-code" 2>&1
