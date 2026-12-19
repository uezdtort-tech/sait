INSERT INTO public.schema_migrations (filename) VALUES ('0078_recipe_purchases_author_read_policy_fix.sql') ON CONFLICT (filename) DO NOTHING;
