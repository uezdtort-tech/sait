#!/bin/bash
grep -rn "api/health" C:/Conditera.ru/src/app/api/ --include="*.ts" --include="*.tsx" -l 2>/dev/null
