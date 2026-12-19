INSERT INTO public.schema_migrations (filename) VALUES ('0103_direct_settlement.sql') ON CONFLICT (filename) DO NOTHING;
