INSERT INTO public.schema_migrations (filename) VALUES ('0006_products_extended.sql') ON CONFLICT (filename) DO NOTHING;
