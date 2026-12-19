import re
with open("docker-compose.supabase.yml", "r") as f:
    content = f.read()
content = content.replace("GOTRUE_DB_DRIVER: [REDACTED]", "GOTRUE_DB_DRIVER: postgres")
content = content.replace("GOTRUE_DB_DATABASE_URL: [REDACTED]://", "GOTRUE_DB_DATABASE_URL: postgresql://")
with open("docker-compose.supabase.yml", "w") as f:
    f.write(content)
print("done")
