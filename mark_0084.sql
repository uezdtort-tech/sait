INSERT INTO public.schema_migrations (filename) VALUES ('0084_order_items_price_version.sql') ON CONFLICT (filename) DO NOTHING;
