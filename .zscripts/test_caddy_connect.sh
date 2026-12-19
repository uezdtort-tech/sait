#!/bin/sh
cd C:/Conditera.ru/sait
docker exec conditera-caddy sh -c "curl -s -o /dev/null -w "web: %{http_code}\n" --max-time 5 http://web:3000/"
docker exec conditera-caddy sh -c "curl -s -o /dev/null -w "auth: %{http_code}\n" --max-time 5 http://conditera-supabase-auth:9999/health"
docker exec conditera-caddy sh -c "curl -s -o /dev/null -w "rest: %{http_code}\n" --max-time 5 http://sait-supabase-rest-1:3000/health"