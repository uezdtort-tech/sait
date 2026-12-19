INSERT INTO public.schema_migrations (filename) VALUES ('0106_storage_buckets.sql') ON CONFLICT (filename) DO NOTHING;
