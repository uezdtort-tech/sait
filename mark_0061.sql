INSERT INTO public.schema_migrations (filename) VALUES ('0061_drop_orders_log_status_trigger.sql') ON CONFLICT (filename) DO NOTHING;
