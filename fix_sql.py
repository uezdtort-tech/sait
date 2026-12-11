content = open('C:/Conditera.ru/mcp-postgres-server.js').read()
content = content.replace('table_schema = \"public\"', "table_schema = 'public'")
open('C:/Conditera.ru/mcp-postgres-server.js', 'w').write(content)
print('Done')
