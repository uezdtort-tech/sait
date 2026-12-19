INSERT INTO public.schema_migrations (filename) VALUES ('0060_p11_hardening_integrity.sql') ON CONFLICT (filename) DO NOTHING;
