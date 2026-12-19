INSERT INTO public.schema_migrations (filename) VALUES ('0102_money_journal_alignment.sql') ON CONFLICT (filename) DO NOTHING;
