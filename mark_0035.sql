INSERT INTO public.schema_migrations (filename) VALUES ('0035_payment_integrity.sql') ON CONFLICT (filename) DO NOTHING;
