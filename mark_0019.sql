INSERT INTO public.schema_migrations (filename) VALUES ('0019_missing_runtime_tables.sql') ON CONFLICT (filename) DO NOTHING;
