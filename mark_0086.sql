INSERT INTO public.schema_migrations (filename) VALUES ('0086_price_history_fixes.sql') ON CONFLICT (filename) DO NOTHING;
