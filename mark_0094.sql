INSERT INTO public.schema_migrations (filename) VALUES ('0094_deduct_rpc_dedup.sql') ON CONFLICT (filename) DO NOTHING;
