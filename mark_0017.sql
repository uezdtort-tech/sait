INSERT INTO public.schema_migrations (filename) VALUES ('0017_sync_missing_tables.sql') ON CONFLICT (filename) DO NOTHING;
