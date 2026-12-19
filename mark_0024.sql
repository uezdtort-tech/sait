INSERT INTO public.schema_migrations (filename) VALUES ('0024_supabase_optimization.sql') ON CONFLICT (filename) DO NOTHING;
