#!/bin/bash
docker exec conditera-web sh -c "psql 'host=pgbouncer port=5432 user=conditera dbname=conditera' -c 'SELECT 1' -t 2>&1"