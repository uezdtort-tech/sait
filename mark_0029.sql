INSERT INTO public.schema_migrations (filename) VALUES ('0029_service_products.sql') ON CONFLICT (filename) DO NOTHING;
