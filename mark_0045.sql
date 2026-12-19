INSERT INTO public.schema_migrations (filename) VALUES ('0045_fix_bonus_balance_rpc_uuid_text.sql') ON CONFLICT (filename) DO NOTHING;
