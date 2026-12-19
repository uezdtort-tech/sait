INSERT INTO public.schema_migrations (filename) VALUES ('0008_geo.sql') ON CONFLICT (filename) DO NOTHING;
