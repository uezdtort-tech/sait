#!/bin/bash
JWT="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiaXNzIjoic3VwYWJhc2UiLCJpYXQiOjE3OTY5MzM2MjksImV4cCI6MTgyODQ2OTYyOSwiYXVkIjoic2VydmljZV9yb2xlIiwic3ViIjoic2VydmljZV9yb2xlIn0.A6O9_XbxpE5WXtk5YV4Qx2SiucSHxVV1jRU4we4B5ZQ"
echo "Testing JWT with Kong..."
curl -s -o /dev/null -w "decor_products: %{http_code}\n" -H "apikey: $JWT" -H "Authorization: Bearer $JWT" "http://localhost:8000/rest/v1/decor_products?select=*"
curl -s -o /dev/null -w "products: %{http_code}\n" -H "apikey: $JWT" -H "Authorization: Bearer $JWT" "http://localhost:8000/rest/v1/products?select=*"
