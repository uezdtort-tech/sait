SELECT rolname, rolsuper FROM pg_roles WHERE rolname = 'supabase';
CREATE EXTENSION IF NOT EXISTS pgcrypto;

