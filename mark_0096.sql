INSERT INTO public.schema_migrations (filename) VALUES ('0096_knowledge_base_rag.sql') ON CONFLICT (filename) DO NOTHING;
