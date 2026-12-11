#!/bin/bash
docker exec conditera-web sh -c "getent hosts pgbouncer"
docker exec conditera-web cat /etc/hosts
