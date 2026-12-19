INSERT INTO public.schema_migrations (filename) VALUES ('0098_release_cancelled_negotiation_bindings.sql') ON CONFLICT (filename) DO NOTHING;
