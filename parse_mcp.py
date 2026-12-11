import sys, json
data = sys.stdin.read()
for line in data.split("\n"):
    if line.startswith("data: "):
        msg = json.loads(line[6:])
        if "result" in msg and "tools" in msg["result"]:
            tools = [t["name"] for t in msg["result"]["tools"]]
            print(f"Found {len(tools)} tools:")
            for t in tools:
                print(f"  - {t}")
