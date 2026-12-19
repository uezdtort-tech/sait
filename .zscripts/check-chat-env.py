import subprocess, json
result = subprocess.run(
    ["docker", "inspect", "conditera-chat", "--format", "{{json .Config.Env}}"],
    capture_output=True, text=True
)
envs = json.loads(result.stdout)
for e in envs:
    if any(k in e for k in ["JWT", "BOT_SECRET", "CHAT_", "REDIS_URL"]):
        print(e)
