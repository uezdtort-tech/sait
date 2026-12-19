INSERT INTO public.schema_migrations (filename) VALUES ('0043_additive_schema_alignment.sql') ON CONFLICT (filename) DO NOTHING;
