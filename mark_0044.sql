INSERT INTO public.schema_migrations (filename) VALUES ('0044_user_challenges_claim.sql') ON CONFLICT (filename) DO NOTHING;
