INSERT INTO public.schema_migrations (filename) VALUES ('0039_release_readiness.sql') ON CONFLICT (filename) DO NOTHING;
