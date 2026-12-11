#!/bin/bash
for route in /api/decor/products /api/products /api/health; do
  code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 http://localhost:3000$route 2>&1)
  echo "$route: $code"
done
