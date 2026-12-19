INSERT INTO public.schema_migrations (filename) VALUES ('0090_cities.sql') ON CONFLICT (filename) DO NOTHING;
