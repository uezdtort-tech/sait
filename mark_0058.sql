INSERT INTO public.schema_migrations (filename) VALUES ('0058_chat_channels_order_unique.sql') ON CONFLICT (filename) DO NOTHING;
