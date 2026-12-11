import os
mig_dir = "C:/Conditera.ru/supabase/migrations"
files = sorted([f for f in os.listdir(mig_dir) if f.endswith('.sql')])
total = 0
for f in files:
    fp = os.path.join(mig_dir, f)
    content = open(fp, encoding='utf-8').read()
    count = content.count('uuid_generate_v4()')
    if count > 0:
        content = content.replace('uuid_generate_v4()', 'gen_random_uuid()')
        open(fp, 'w', encoding='utf-8').write(content)
        total += count
        print(f + ': ' + str(count) + ' replacements')
print('Total:', total)
