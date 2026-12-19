INSERT INTO public.schema_migrations (filename) VALUES ('0050_hot_path_indexes.sql') ON CONFLICT (filename) DO NOTHING;
