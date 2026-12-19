INSERT INTO public.schema_migrations (filename) VALUES ('0053_ops_center.sql') ON CONFLICT (filename) DO NOTHING;
