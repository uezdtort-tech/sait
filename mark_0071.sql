INSERT INTO public.schema_migrations (filename) VALUES ('0071_inventory_writeoff_idempotency_rls.sql') ON CONFLICT (filename) DO NOTHING;
