INSERT INTO public.schema_migrations (filename) VALUES ('0068_recipe_marketplace_bridge.sql') ON CONFLICT (filename) DO NOTHING;
