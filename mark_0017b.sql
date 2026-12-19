INSERT INTO public.schema_migrations (filename) VALUES ('0017b_channel_moderation.sql') ON CONFLICT (filename) DO NOTHING;
