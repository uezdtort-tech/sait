#!/bin/bash
echo "=== DATABASE vars ==="
docker exec conditera-web sh -c "env | grep -i database | sort"
echo ""
echo "=== JWT vars ==="
docker exec conditera-web sh -c "env | grep -i jwt | sort"
echo ""
echo "=== SUPABASE vars ==="
docker exec conditera-web sh -c "env | grep -i supabase | sort"
