INSERT INTO public.schema_migrations (filename) VALUES ('0042_profile_notify_prefs.sql') ON CONFLICT (filename) DO NOTHING;
