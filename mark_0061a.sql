INSERT INTO public.schema_migrations (filename) VALUES ('0061a_user_consent_events.sql') ON CONFLICT (filename) DO NOTHING;
