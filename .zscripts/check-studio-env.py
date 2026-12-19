import subprocess, json
result = subprocess.run(
    ["docker", "inspect", "conditera-supabase-studio", "--format", "{{json .Config.Env}}"],
    capture_output=True, text=True
)
envs = json.loads(result.stdout)
for e in envs:
    if any(k in e.lower() for k in ["anon", "service", "meta", "rest", "url", "database", "pg"]):
        print(e)
