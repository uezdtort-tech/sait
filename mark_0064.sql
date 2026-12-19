INSERT INTO public.schema_migrations (filename) VALUES ('0064_product_slices_rls.sql') ON CONFLICT (filename) DO NOTHING;
