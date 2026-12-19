INSERT INTO public.schema_migrations (filename) VALUES ('0085_offer_expiry.sql') ON CONFLICT (filename) DO NOTHING;
