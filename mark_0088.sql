INSERT INTO public.schema_migrations (filename) VALUES ('0088_ai_assistant_repair.sql') ON CONFLICT (filename) DO NOTHING;
