INSERT INTO public.schema_migrations (filename) VALUES ('0075_recipe_purchases_recipe_fk_fix.sql') ON CONFLICT (filename) DO NOTHING;
