#!/bin/bash
find "C:/Conditera.ru/src/lib" -name "*pool*" -type f | head -1 | while read f; do cat "$f"; done
