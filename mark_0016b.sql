INSERT INTO public.schema_migrations (filename) VALUES ('0016b_prisma_enums.sql') ON CONFLICT (filename) DO NOTHING;
