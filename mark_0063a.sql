INSERT INTO public.schema_migrations (filename) VALUES ('0063a_financial_ledger.sql') ON CONFLICT (filename) DO NOTHING;
