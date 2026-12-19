INSERT INTO public.schema_migrations (filename) VALUES ('0069_recipe_jsonb_normalization.sql') ON CONFLICT (filename) DO NOTHING;
