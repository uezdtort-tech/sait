INSERT INTO public.schema_migrations (filename) VALUES ('0007_tenders.sql') ON CONFLICT (filename) DO NOTHING;
