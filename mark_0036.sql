INSERT INTO public.schema_migrations (filename) VALUES ('0036_payout_integrity.sql') ON CONFLICT (filename) DO NOTHING;
