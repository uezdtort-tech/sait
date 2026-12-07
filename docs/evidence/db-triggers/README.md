# Evidence: дефекты триггеров агрегатов (PG17) и их исправление (миграция 0100)

Дата: 2026-12-07. Среда: embedded PostgreSQL 17 (port 54329, `bun run db:start`),
схема: compat 0000 + все миграции 0001..0099 (ledger 106 файлов), без demo-сидов.

## Файлы

- `baseline-defect-reproduced-2026-12-07T17-04Z.log` — зонд ДО миграции 0100:
  T1–T4 PASS = дефект воспроизведён (DELETE проходит, агрегат протухает);
  T5 = `get_product_price_at` существует и резолвит legacy-товар синтезом из
  products.price; T6 = grants `auto_assign_confectioner` — только
  postgres/service_role (закрыто 0077).
- `post-fix-0100-verified-2026-12-07T17-07Z.log` — зонд ПОСЛЕ 0100
  (`PROBE_EXPECT=fixed`): T1–T4 PASS = агрегаты пересчитываются корректно,
  включая перенос отзыва между товарами (старый товар 0/0, новый 5/1).

## Инструмент

`scripts/db/probe-trigger-defects.mjs` — плейсбох-зонд: фикстуры в одной
транзакции, финальный ROLLBACK (данных не оставляет). Режимы:

- `node scripts/db/probe-trigger-defects.mjs` — PASS при воспроизведении дефекта;
- `PROBE_EXPECT=fixed node scripts/db/probe-trigger-defects.mjs` — PASS при
  корректном поведении (верификация 0100).

## Ключевой факт механики (важно для интерпретации)

На PG17 обращение `NEW.<колонка>` в DELETE-триггере НЕ бросает ошибку
("record new is not assigned yet") — NEW это NULL-композит известного rowtype,
поэтому `WHERE id = NEW.fk` матчит 0 строк и триггер «успешно» обновляет
ничего. Следствие: тихая порча агрегатов, а не исключения. До верификации
предполагался вариант «DELETE падает с ошибкой» — эмпирика опровергла.

## Повторное воспроизведение

На любой среде с применёнными 0001..0099 (без 0100):

    node scripts/db/probe-trigger-defects.mjs

Ожидание: T1–T4 PASS (дефект), T5 PASS, T6 PASS (grants — по состоянию среды).
После применения 0100: `PROBE_EXPECT=fixed node scripts/db/probe-trigger-defects.mjs`
— все PASS.
