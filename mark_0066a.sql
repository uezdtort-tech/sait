INSERT INTO public.schema_migrations (filename) VALUES ('0066a_service_role_default_grants.sql') ON CONFLICT (filename) DO NOTHING;
