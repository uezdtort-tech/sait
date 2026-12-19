INSERT INTO public.schema_migrations (filename) VALUES ('0025_grants_and_fixes.sql') ON CONFLICT (filename) DO NOTHING;
