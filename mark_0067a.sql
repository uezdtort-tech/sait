INSERT INTO public.schema_migrations (filename) VALUES ('0067a_repair_updated_at_triggers.sql') ON CONFLICT (filename) DO NOTHING;
