INSERT INTO public.schema_migrations (filename) VALUES ('0032_db_fixes_and_optimization.sql') ON CONFLICT (filename) DO NOTHING;
