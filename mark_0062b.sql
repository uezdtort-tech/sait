INSERT INTO public.schema_migrations (filename) VALUES ('0062b_reference_catalog.sql') ON CONFLICT (filename) DO NOTHING;
