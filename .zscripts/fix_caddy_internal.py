with open('C:/Conditera.ru/sait/Caddyfile', 'r') as f:
    content = f.read()

internal_routes = '''        # ===== Внутренние Supabase API для серверных вызовов (admin, OAuth callback) =====
        # Маршрутизирует /auth/v1/* в GoTrue, /rest/v1/* в PostgREST и т.д.
        # Это нужно потому что supabaseAdmin использует один URL для всех операций.
        handle /auth/v1/* {
                reverse_proxy conditera-supabase-auth:9999 {
                        transport http {
                                read_timeout 60s
                                write_timeout 60s
                                dial_timeout 5s
                        }
                }
        }

        handle /rest/v1/* {
                reverse_proxy sait-supabase-rest-1:3000 {
                        transport http {
                                read_timeout 60s
                                write_timeout 60s
                                dial_timeout 5s
                        }
                }
        }

        handle /realtime/v1/* {
                reverse_proxy conditera-supabase-realtime:8099 {
                        transport http {
                                read_timeout 60s
                                write_timeout 60s
                                dial_timeout 5s
                        }
                }
        }

        handle /storage/v1/* {
                reverse_proxy sait-supabase-storage:5000 {
                        transport http {
                                read_timeout 60s
                                write_timeout 60s
                                dial_timeout 5s
                        }
                }
        }

'''

marker = '        # ===== Маршрутизация Supabase и API приложения =====\n'
if marker in content:
    content = content.replace(marker, internal_routes + marker, 1)
    with open('C:/Conditera.ru/sait/Caddyfile', 'w') as f:
        f.write(content)
    print('Caddyfile updated with internal Supabase routes')
else:
    print('Marker not found!')
    print('Looking for marker:', repr(marker))