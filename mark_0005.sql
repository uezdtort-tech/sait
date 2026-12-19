INSERT INTO public.schema_migrations (filename) VALUES ('0005_crm_cms.sql') ON CONFLICT (filename) DO NOTHING;
