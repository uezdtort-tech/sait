p = "C:/Conditera.ru/supabase/migrations/0001_init.sql"
s = open(p, encoding="utf-8").read()
count = s.count("uuid_generate_v4()")
s = s.replace("uuid_generate_v4()", "gen_random_uuid()")
open(p, "w", encoding="utf-8").write(s)
print("replaced:", count)
