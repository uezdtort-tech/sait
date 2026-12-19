INSERT INTO public.schema_migrations (filename) VALUES ('0080_cart_remove_zombie_check.sql') ON CONFLICT (filename) DO NOTHING;
