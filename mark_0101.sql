INSERT INTO public.schema_migrations (filename) VALUES ('0101_security_surface_closures.sql') ON CONFLICT (filename) DO NOTHING;
