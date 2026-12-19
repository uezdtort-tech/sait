INSERT INTO public.schema_migrations (filename) VALUES ('0095_user_favorite_cities.sql') ON CONFLICT (filename) DO NOTHING;
