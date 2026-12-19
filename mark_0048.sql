INSERT INTO public.schema_migrations (filename) VALUES ('0048_inventory_atomic_movement.sql') ON CONFLICT (filename) DO NOTHING;
