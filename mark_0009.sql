INSERT INTO public.schema_migrations (filename) VALUES ('0009_cms_payments_extended.sql') ON CONFLICT (filename) DO NOTHING;
