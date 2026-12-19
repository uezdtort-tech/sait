INSERT INTO public.schema_migrations (filename) VALUES ('0083_product_price_history.sql') ON CONFLICT (filename) DO NOTHING;
