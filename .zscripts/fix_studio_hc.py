with open("docker-compose.supabase.yml", "r") as f:
    lines = f.readlines()
lines[554] = '      test: ["CMD-SHELL", "node -e \\'require(\\\'http\\\').get(\\\'http://localhost:3000/\\\', r => process.exit(r.statusCode === 200 ? 0 : 1))\\' || exit 1"]\n'
with open("docker-compose.supabase.yml", "w") as f:
    f.writelines(lines)
print("Done")
