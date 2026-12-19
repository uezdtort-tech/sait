INSERT INTO public.schema_migrations (filename) VALUES ('0100_trigger_aggregate_integrity.sql') ON CONFLICT (filename) DO NOTHING;
