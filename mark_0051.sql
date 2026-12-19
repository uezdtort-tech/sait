INSERT INTO public.schema_migrations (filename) VALUES ('0051_hot_query_indexes.sql') ON CONFLICT (filename) DO NOTHING;
