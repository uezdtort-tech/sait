INSERT INTO public.schema_migrations (filename) VALUES ('0067_recipe_ingredients_normalization.sql') ON CONFLICT (filename) DO NOTHING;
