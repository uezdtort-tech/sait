INSERT INTO public.schema_migrations (filename) VALUES ('0018_audit_log_table.sql') ON CONFLICT (filename) DO NOTHING;
