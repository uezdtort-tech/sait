SELECT tablename, tableowner FROM pg_tables WHERE tablename LIKE '%decor%' OR tablename LIKE '%product%' OR tablename LIKE '%recipe%' OR tablename LIKE '%decor_shop%' ORDER BY tablename;
SELECT schemaname, tablename, tableowner, rowsecurity FROM pg_tables WHERE tablename = 'decor_products';
SELECT grantee, privilege_type FROM information_schema.role_table_grants WHERE table_name = 'decor_products' ORDER BY grantee, privilege_type;

