INSERT INTO public.schema_migrations (filename) VALUES ('0015_uploads_registry.sql') ON CONFLICT (filename) DO NOTHING;
