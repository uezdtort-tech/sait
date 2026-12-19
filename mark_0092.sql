INSERT INTO public.schema_migrations (filename) VALUES ('0092_recipe_acceptances_canonical.sql') ON CONFLICT (filename) DO NOTHING;
