INSERT INTO public.schema_migrations (filename) VALUES ('0082_cms_versions_audit.sql') ON CONFLICT (filename) DO NOTHING;
