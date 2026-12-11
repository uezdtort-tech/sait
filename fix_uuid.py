p = "C:/Conditera.ru/supabase/migrations/0001_init.sql"
s = open(p, encoding="utf-8").read()
marker = 'CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;'
insert = marker + chr(10) + chr(10) + '-- uuid-ossp для gen_random_uuid / uuid_generate_v4 на vanilla PostgreSQL' + chr(10) + 'CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA public;'
if marker not in s:
    print("MARKER NOT FOUND")
elif 'uuid-ossp' in s:
    print("ALREADY PRESENT")
else:
    s = s.replace(marker, insert)
    open(p, "w", encoding="utf-8").write(s)
    print("done")
