#!/bin/bash
export PGPASSWORD="$POSTGRES_PASSWORD"
psql -h 127.0.0.1 -U supabase -d postgres -c "CREATE DATABASE supabase OWNER supabase;"
