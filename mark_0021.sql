INSERT INTO public.schema_migrations (filename) VALUES ('0021_holidays_events.sql') ON CONFLICT (filename) DO NOTHING;
