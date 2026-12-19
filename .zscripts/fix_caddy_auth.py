for fname in ["Caddyfile"]:
    with open(fname, "r") as f:
        lines = f.readlines()
    new_lines = []
    in_auth_block = False
    for line in lines:
        if line.strip() == "@supabase_auth path /api/auth/v1/*":
            in_auth_block = True
            new_lines.append(line)
        elif in_auth_block and "reverse_proxy" in line and "sait-supabase-rest-1" in line:
            new_lines.append(line.replace("sait-supabase-rest-1:3000", "conditera-supabase-auth:9999"))
            in_auth_block = False
        elif in_auth_block and line.strip().startswith("handle @") and "@supabase_auth" not in line:
            in_auth_block = False
            new_lines.append(line)
        else:
            new_lines.append(line)
    with open(fname, "w") as f:
        f.writelines(new_lines)
print("Done")