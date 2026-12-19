INSERT INTO public.schema_migrations (filename) VALUES ('0077_release_security_closures.sql') ON CONFLICT (filename) DO NOTHING;
