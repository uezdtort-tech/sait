INSERT INTO public.schema_migrations (filename) VALUES ('0034_money_path_identity.sql') ON CONFLICT (filename) DO NOTHING;
