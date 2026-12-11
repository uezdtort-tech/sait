#!/bin/bash
echo "=== Yandex OAuth details ==="
curl -s -D - --max-time 10 "http://localhost:8000/auth/v1/authorize?provider=yandex" 2>&1 | head -20
echo ""
echo "=== VK OAuth details ==="
curl -s -D - --max-time 10 "http://localhost:8000/auth/v1/authorize?provider=vk" 2>&1 | head -20
echo ""
echo "=== Google OAuth redirect location ==="
curl -s -D - --max-time 10 "http://localhost:8000/auth/v1/authorize?provider=google" 2>&1 | head -20
