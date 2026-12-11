#!/bin/bash
echo "Testing APIs"
curl -s -o /dev/null -w "decor_products: %{http_code}\n" http://localhost:3000/api/decor/products
curl -s -o /dev/null -w "health: %{http_code}\n" http://localhost:3000/api/health
