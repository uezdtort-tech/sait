INSERT INTO public.schema_migrations (filename) VALUES ('0055_business_scale.sql') ON CONFLICT (filename) DO NOTHING;
