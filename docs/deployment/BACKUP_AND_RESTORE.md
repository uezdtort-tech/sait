# BACKUP AND RESTORE — резервное копирование Conditera

> Обновлено: 2026-10-22 · цикл backup → restore → verify проверен живьём
> (604 строки / 231 таблица, VERIFY PASS)

## 1. Доктрина

- **Схема** восстанавливается из миграций git (`supabase/migrations/*.sql`,
  journal `schema_migrations`, fail-fast) — источник схемы один: репозиторий.
- **Данные** — логический data-only дамп `scripts/db/backup-pg.mjs` (COPY-формат
  PostgreSQL, типобезопасный; generated-колонки пересчитываются сервером).
- Дамп не содержит секретов (читает DATABASE_URL из .env.local/окружения);
  сам дамп данных содержит ПЕРСОНАЛЬНЫЕ данные — хранить с ограничением доступа.

## 2. Команды (режим A, embedded/dev PG)

```bash
# Бэкап (файл + манифест с sha256 и числом строк по таблицам)
node scripts/db/backup-pg.mjs --out backups/conditera-$(date +%Y%m%d-%H%M).sql

# Восстановление в существующую БД С СОВПАДАЮЩЕЙ СХЕМОЙ
node scripts/db/restore-pg.mjs --file backups/conditera-….sql [--database <имя_бд>] --verify

# Проверка восстановления (обязательный шаг) — входит в --verify:
#   TRUNCATE всех таблиц одним стейтментом → COPY-поток → сверка count(*) с манифестом
```

⚠️ Восстановление ЗАМЕНЯЕТ данные целевой БД (TRUNCATE всех таблиц внутри
транзакции). Для проверки используйте отдельную БД:

```bash
psql -h 127.0.0.1 -p 54329 -U postgres -c "CREATE DATABASE conditera_check TEMPLATE conditera"
node scripts/db/restore-pg.mjs --file backups/….sql --database conditera_check --verify
psql … -c "DROP DATABASE conditera_check"
```

(В docker-варианте то же через `docker exec conditera-db pg_dump/pg_restore` —
см. §4; встроенного psql в хостовой среде может не быть.)

## 3. Инвариант финансов после восстановления

После любого restore обязательно:

```bash
node scripts/verify/balance-ledger-verify.mjs        # sum(журнал) == balance по всем кондитерам
node scripts/verify/escrow-journal-verify.mjs        # сквозной эскроу→журнал (нужен запущенный :3000)
```

Расхождение при `tx_count = 0` (операции до внедрения журнала 0064) лечится
`--fix-baseline`; при `tx_count > 0` — только ручная сверка (см. вывод скрипта).

## 4. Режим B (Docker) — бэкап средствами контейнера

```bash
# Логический дамп штатным pg_dump внутри контейнера (schema+data)
docker exec conditera-db pg_dump -U conditera -d conditera -Fc \
  > backups/conditera-$(date +%Y%m%d-%H%M).dump

# Восстановление (в пустую БД с применёнными миграциями)
docker exec -i conditera-db pg_restore -U conditera -d conditera --clean --if-exists < backups/conditera-….dump
```

Оба пути (Node-скрипты и pg_dump) взаимозаменяемы по смыслу; выберите ОДИН
как основной, второй — как контрольный.

## 5. Регламент (предложение владельцу)

| Тип | Частота | Хранение | Проверка |
|---|---|---|---|
| Автобэкап перед миграциями/обновлением | каждый deploy | локальный диск + внешняя копия | restore→verify на копии БД |
| Ночной дамп | cron: `0 3 * * *` | 14 дней ротация | еженедельно VERIFY PASS |
| Перед опасными операциями (массовые правки, payout-сессии) | вручную | + внешняя копия | немедленно verify |

Пример cron (ПК владельца):

```
0 3 * * * cd /path/to/conditera && node scripts/db/backup-pg.mjs --out backups/auto-$(date +\%Y\%m\%d).sql >> backups/backup.log 2>&1
```

## 6. Известные границы

- Дамп НЕ включает файлы Storage на диске (upload/storage/) — копируйте каталог
  вместе с бэкапом (`tar czf storage-….tgz upload/storage/`), либо используйте
  бакетное хранилище.
- Восстановление требует совпадающей СХЕМЫ: сначала миграции целевой БД до
  того же ledger-состояния, затем данные.
- `TRUNCATE` в restore выполняется одним стейтментом по всем таблицам —
  по-табличный `TRUNCATE … CASCADE` в алфавитном порядке стирал бы уже
  восстановленные зависимые таблицы (найдено и закрыто при проверке цикла).
