import subprocess
result = subprocess.run(['cat', '/etc/postgresql/pg_hba.conf'], capture_output=True, text=True)
print(result.stdout[:500])
