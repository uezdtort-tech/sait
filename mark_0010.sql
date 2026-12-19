INSERT INTO public.schema_migrations (filename) VALUES ('0010_extended_catalog.sql') ON CONFLICT (filename) DO NOTHING;
