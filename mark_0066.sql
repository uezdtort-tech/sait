INSERT INTO public.schema_migrations (filename) VALUES ('0066_recipe_children.sql') ON CONFLICT (filename) DO NOTHING;
