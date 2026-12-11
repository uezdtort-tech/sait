#!/bin/bash
echo "=== Try alternative Yandex docs URLs ==="
curl -s --max-time 15 -o /dev/null -w "yandex.ru/dev/id/doc/ru/: %{http_code}\n" "https://yandex.ru/dev/id/doc/ru/" 2>&1
curl -s --max-time 15 -o /dev/null -w "yandex.com/dev/id/doc/ru/: %{http_code}\n" "https://yandex.com/dev/id/doc/ru/" 2>&1
curl -s --max-time 15 -o /dev/null -w "yandex.ru/dev/id/: %{http_code}\n" "https://yandex.ru/dev/id/" 2>&1
curl -s --max-time 15 -o /dev/null -w "oauth.yandex.ru/: %{http_code}\n" "https://oauth.yandex.ru/" 2>&1
