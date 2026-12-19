INSERT INTO public.schema_migrations (filename) VALUES ('0064a_supplier_procurement.sql') ON CONFLICT (filename) DO NOTHING;
