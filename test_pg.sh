#!/bin/bash
docker exec conditera-web sh -c "echo > /dev/tcp/172.18.0.5/5432 2>&1 && echo OPEN_5432 || echo CLOSED_5432"
docker exec conditera-web sh -c "echo > /dev/tcp/172.18.0.5/6432 2>&1 && echo OPEN_6432 || echo CLOSED_6432"
