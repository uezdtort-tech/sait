SELECT datname, datdba FROM pg_database WHERE datname = 'supabase';
SELECT rolname FROM pg_roles WHERE oid = (SELECT datdba FROM pg_database WHERE datname = 'supabase');

