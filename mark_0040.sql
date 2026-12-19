INSERT INTO public.schema_migrations (filename) VALUES ('0040_local_runtime.sql') ON CONFLICT (filename) DO NOTHING;
