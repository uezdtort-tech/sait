with open(r"C:/Conditera.ru/src/app/api/auth/oauth/[provider]/callback/route.ts","r") as f:
    c = f.read()

old = "const body = new URLSearchParams({\n    grant_type: "authorization_code",\n    code,\n    client_id: config!.clientId,\n    code_verifier: codeVerifier,\n  });\n  if (config!.clientSecret) body.set("client_secret", config!.clientSecret);\n  const res = await fetch("https://oauth.yandex.ru/token", {"

new = "const body = new URLSearchParams({\n    grant_type: "authorization_code",\n    code,\n    client_id: config!.clientId,\n    code_verifier: codeVerifier,\n    // device_id рекомендуется Яндексом для отслеживания устройства\n    device_id: "conditera-web",\n  });\n  if (config!.clientSecret) body.set("client_secret", config!.clientSecret);\n  const res = await fetch("https://oauth.yandex.ru/token", {"

if old in c:
    c = c.replace(old, new)
    with open(r"C:/Conditera.ru/src/app/api/auth/oauth/[provider]/callback/route.ts","w") as f:
        f.write(c)
    print("SUCCESS: device_id added to Yandex token exchange")
else:
    print("NOT FOUND")
    idx = c.find("grant_type: "authorization_code"")
    if idx >= 0:
        print(repr(c[idx:idx+200]))
