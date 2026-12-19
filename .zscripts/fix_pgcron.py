with open('supabase/migrations/0001_init.sql', 'r') as f:
    content = f.read()

old = "DO \$pgcron\$\nBEGIN\n  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN\n    EXECUTE '-- pg_cron skipped (requires cron.database_name) WITH SCHEMA extensions';\n  ELSE\n    RAISE NOTICE 'pg_cron недоступен в этом окружении — пропуск (планировщик: приложение/scheduled_jobs)';\n  END IF;\nEND\n\$pgcron\$;"

new = "DO \$pgcron\$\nBEGIN\n  RAISE NOTICE 'pg_cron пропущен в этом окружении';\nEND\n\$pgcron\$;"

if old in content:
    content = content.replace(old, new)
    print('Replaced pg_cron block')
else:
    print('Could not find exact block, checking for partial...')
    if "EXECUTE '-- pg_cron skipped" in content:
        content = content.replace("    EXECUTE '-- pg_cron skipped (requires cron.database_name) WITH SCHEMA extensions';", "    -- pg_cron skipped")
        print('Fixed broken EXECUTE line')

with open('supabase/migrations/0001_init.sql', 'w') as f:
    f.write(content)
print('Done')
