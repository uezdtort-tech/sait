INSERT INTO public.schema_migrations (filename) VALUES ('0054_order_lifecycle_capacity.sql') ON CONFLICT (filename) DO NOTHING;
