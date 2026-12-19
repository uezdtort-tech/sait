INSERT INTO public.schema_migrations (filename) VALUES ('0046_inventory_movements.sql') ON CONFLICT (filename) DO NOTHING;
