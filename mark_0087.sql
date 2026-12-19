INSERT INTO public.schema_migrations (filename) VALUES ('0087_cms_public_defaults.sql') ON CONFLICT (filename) DO NOTHING;
