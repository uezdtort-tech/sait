INSERT INTO public.schema_migrations (filename) VALUES ('0020_filling_moderation.sql') ON CONFLICT (filename) DO NOTHING;
