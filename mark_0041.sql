INSERT INTO public.schema_migrations (filename) VALUES ('0041_refund_idempotency.sql') ON CONFLICT (filename) DO NOTHING;
