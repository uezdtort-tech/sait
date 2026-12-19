INSERT INTO public.schema_migrations (filename) VALUES ('0033_venue_bookings.sql') ON CONFLICT (filename) DO NOTHING;
