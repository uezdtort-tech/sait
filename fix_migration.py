p = "C:/Conditera.ru/supabase/migrations/0001_init.sql"
s = open(p, encoding="utf-8").read()
marker = "END" + chr(10) + "$pgsodium$;" + chr(10) + chr(10) + "-- ===== 2. Enums ====="
insert = """END
$pgsodium$;

-- ===== 1.5. Auth schema (vanilla PostgreSQL compatibility) =====
-- Supabase создаёт схему auth и таблицу auth.users через GoTrue.
-- На vanilla PostgreSQL создаём их вручную для совместимости с миграциями.
CREATE SCHEMA IF NOT EXISTS auth;

CREATE TABLE IF NOT EXISTS auth.users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email TEXT UNIQUE,
  encrypted_password TEXT,
  raw_app_meta_data JSONB DEFAULT '{}',
  raw_user_meta_data JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- auth.uid() — Supabase функция для RLS; на vanilla PG возвращаем NULL
CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID AS $$
  SELECT NULL::UUID;
$$ LANGUAGE sql IMMUTABLE;

-- ===== 2. Enums ====="""
if marker not in s:
    print("MARKER NOT FOUND")
else:
    s = s.replace(marker, insert)
    open(p, "w", encoding="utf-8").write(s)
    print("done")
