SELECT extname, extversion FROM pg_extension WHERE extname = 'pgcrypto';
SELECT nspname, extname FROM pg_extension ext JOIN pg_namespace nsp ON ext.extnamespace = nsp.oid WHERE extname = 'pgcrypto';

