INSERT INTO public.schema_migrations (filename) VALUES ('0093_direct_payments.sql') ON CONFLICT (filename) DO NOTHING;
