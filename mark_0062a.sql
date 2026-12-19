INSERT INTO public.schema_migrations (filename) VALUES ('0062a_cart_sync_custom.sql') ON CONFLICT (filename) DO NOTHING;
