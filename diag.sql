SELECT current_database(), current_user, session_user;
SELECT rolname, rolsuper FROM pg_roles WHERE rolname = 'supabase';
SELECT * FROM pg_extension WHERE extname = 'pgcrypto';
SELECT * FROM pg_available_extensions WHERE name = 'pgcrypto';

