INSERT INTO public.schema_migrations (filename) VALUES ('0065_recipes_content_extension.sql') ON CONFLICT (filename) DO NOTHING;
