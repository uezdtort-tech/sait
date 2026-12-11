#!/bin/bash
echo "=== Site status ==="
curl -s -o /dev/null -w "Home: %{http_code}\n" --max-time 10 http://localhost:3000/

echo "=== Kong auth endpoints ==="
curl -s -o /dev/null -w "Google authorize: %{http_code}\n" --max-time 10 "http://localhost:8000/auth/v1/authorize?provider=google"
curl -s -o /dev/null -w "Yandex authorize: %{http_code}\n" --max-time 10 "http://localhost:8000/auth/v1/authorize?provider=yandex"
curl -s -o /dev/null -w "VK authorize: %{http_code}\n" --max-time 10 "http://localhost:8000/auth/v1/authorize?provider=vk"

echo ""
echo "=== Kong auth health ==="
curl -s --max-time 10 http://localhost:8000/auth/v1/health 2>&1 | head -5
