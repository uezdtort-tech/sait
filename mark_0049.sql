INSERT INTO public.schema_migrations (filename) VALUES ('0049_inventory_write_off_idempotency.sql') ON CONFLICT (filename) DO NOTHING;
