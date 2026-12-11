#!/bin/bash
echo "=== Next.js OAuth check endpoints ==="
echo "Google check:"
curl -s --max-time 10 "http://localhost:3000/api/auth/oauth/google?mode=check" 2>&1
echo
echo "Yandex check:"
curl -s --max-time 10 "http://localhost:3000/api/auth/oauth/yandex?mode=check" 2>&1
echo
echo "VK check:"
curl -s --max-time 10 "http://localhost:3000/api/auth/oauth/vk?mode=check" 2>&1
echo
echo "=== Next.js OAuth redirect endpoints ==="
echo "Google redirect:"
curl -s -D - --max-time 10 "http://localhost:3000/api/auth/oauth/google" 2>&1 | head -15
echo
echo "Yandex redirect:"
curl -s -D - --max-time 10 "http://localhost:3000/api/auth/oauth/yandex" 2>&1 | head -15
echo
echo "VK redirect:"
curl -s -D - --max-time 10 "http://localhost:3000/api/auth/oauth/vk" 2>&1 | head -15
