with open(r'C:/Conditera.ru/src/app/api/auth/oauth/[provider]/route.ts','r') as f:
    c = f.read()
old = '    case "yandex": {\n      params.set("scope", "login:email login:info");\n      params.set("code_challenge", codeChallenge);\n      params.set("code_challenge_method", "S256");\n      return `https://oauth.yandex.ru/authorize?${params.toString()}`;'
new = '    case "yandex": {\n      params.set("scope", "login:email login:info");\n      params.set("code_challenge", codeChallenge);\n      params.set("code_challenge_method", "S256");\n      // Язык интерфейса авторизации — по умолчанию русский (рекомендация Яндекс ID).\n      params.set("lang", "ru");\n      // force_confirm=true заставит пользователя повторно подтвердить доступ,\n      // даже если у него уже есть активная сессия Яндекса.\n      // Раскомментировать при необходимости:\n      // params.set("force_confirm", "true");\n      return `https://oauth.yandex.ru/authorize?${params.toString()}`;'
if old in c:
    c = c.replace(old, new)
    with open(r'C:/Conditera.ru/src/app/api/auth/oauth/[provider]/route.ts','w') as f:
        f.write(c)
    print('SUCCESS')
else:
    print('NOT FOUND')
    idx = c.find('case "yandex"')
    if idx >= 0:
        print(repr(c[idx:idx+200]))
