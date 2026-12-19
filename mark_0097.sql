INSERT INTO public.schema_migrations (filename) VALUES ('0097_channel_defaults.sql') ON CONFLICT (filename) DO NOTHING;
