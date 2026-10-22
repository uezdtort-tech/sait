# SMOKE TESTS — проверка локального развёртывания

> Обновлено: 2026-10-22 · Результаты актуального прогона — в финальном отчёте
> Local Deployment Readiness. Все команды выполнялись на
> `release-candidate/gate-20`.

## 1. Быстрый smoke (после каждого старта)

```bash
node scripts/deployment/smoke-local.mjs                # режим A (или --base http://127.0.0.1:3000)
```

Проверяет без изменения данных: health, страницы (/, /catalog, /tenders),
CSRF, демо-вход (JWT), журнал баланса кондитера с on-line сверкой
`sum(журнал) == balance`, health chat (:3030) и n8n-receiver (:5678) —
последние два опциональны (⊘ если не запущены).

Ожидаемый вывод: `SMOKE PASS` (9/9 при поднятых chat+receiver).

## 2. Профильные верификаторы (после миграций/обновления)

| Скрипт | Что доказывает | Прошлый результат |
|---|---|---|
| `node scripts/verify/balance-ledger-verify.mjs` | инвариант `sum(журнал)==balance` по всем кондитерам + round-trip deduct→add с balanceAfter | PASS (инвариант + round-trip) |
| `node scripts/verify/escrow-journal-verify.mjs` | сквозной cron escrow-release → RPC → строка журнала; идемпотентность повтора | PASS (8/8 чеков) |
| `node scripts/verify/loyalty-redeem-race-verify.mjs` | двойное списание бонусов исключено (живая гонка) | PASS ×2 |
| `node scripts/verify/checkout-idempotency-verify.mjs` | идемпотентный checkout (серверные цены, replay) | 15/15 |
| `node scripts/verify/order-lifecycle-verify.mjs` | полный цикл заказа (статусы, CAS) | 81/81 |
| `node scripts/verify/inventory-concurrency-verify.mjs` | склад: конкурентные списания без отрицательных остатков | 8/8 |
| `node scripts/verify/product-media-verify.mjs` | медиа товаров: authz/приватность | 63/63 |
| `node scripts/verify/recovery-verify.sh` | восстановление доступа: токен→смена→вход→replay-отказ→no-enumeration | 7/7 |

Требуют запущенного `:3000` (escrow/recovery) и/или прямого доступа к БД.

## 3. Ручной браузерный минимум (перед приёмкой заказов)

1. `/` → `/catalog?q=торт` — фильтр применился, URL сохранился, F5 не сбросил.
2. Демо-вход покупателя → корзина → checkout (без YooKassa-ключей: честный
   503 «платёж недоступен» — заказ создан, оплата не притворяется успешной).
3. Кондитер: дашборд → новая заявка → принять → «готово» →
   `GET /api/confectioner/transactions` показывает `escrow_release` после
   cron-релиза (или запустить `escrow-journal-verify.mjs`).
4. Чат покупатель↔кондитер: сообщение доставлено, видно после reload.
5. `/tenders` — честное пустое состояние (нет демо-записей).
6. Смена пароля: `/api/auth/reset-password` (local delivery) → вход с новым →
   откат демо-пароля `node scripts/restore-demo-password.mjs <email> Demo123!`.

## 4. E2E-набор (при обновлении кода)

```bash
bunx playwright test tests/e2e/smoke.spec.ts --workers=1
bunx playwright test tests/e2e/full-flow.spec.ts --workers=1
bunx playwright test tests/e2e/payment-webhook-idempotency.spec.ts --workers=1
# полный набор — 9 спеков, ~217 тестов; на машинах <8GB RAM — по одному спеку
```

## 5. Демо-доступы и их смена (локально)

Демо-аккаунты `@demo.ru` / `Demo123!` создаются `scripts/db/setup.mjs` —
только для локальной среды. Перед приёмом реальных пользователей:
сменить пароли демо-аккаунтов или удалить их
(`node scripts/restore-demo-password.mjs customer@demo.ru <новыйПароль>`
меняет пароль; удаление — SQL по `profiles.email`).

## 6. Платежи

- Без `YOOKASSA_*` ключей: checkout 503 до создания заказа — честный отказ.
- Локальный тестовый режим: `mock_*`-идентификаторы платежа обрабатываются
  мок-транспортом ТОЛЬКО вне production (в prod отклоняются) — использовать
  явно и не смешивать с реальными заказами.
- Боевые платежи — только с боевыми ключами и после проверки провайдером
  (владелец, отдельный шаг).
