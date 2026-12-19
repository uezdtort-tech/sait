INSERT INTO public.schema_migrations (filename) VALUES ('0104_inventory_reservations.sql') ON CONFLICT (filename) DO NOTHING;
