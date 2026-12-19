INSERT INTO public.schema_migrations (filename) VALUES ('0072_recipe_purchases_entitlement.sql') ON CONFLICT (filename) DO NOTHING;
