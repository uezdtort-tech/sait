#!/bin/bash
echo "=== Yandex ID docs main page ==="
curl -s --max-time 15 "https://yandex.ru/dev/id/doc/ru/" 2>&1 | head -200
