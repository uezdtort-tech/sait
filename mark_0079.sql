INSERT INTO public.schema_migrations (filename) VALUES ('0079_diagnostics_incidents.sql') ON CONFLICT (filename) DO NOTHING;
