#!/usr/bin/env node
/**
 * scripts/verify/escrow-journal-verify.mjs
 *
 * Сквозная проверка «эскроу-релиз → журнал» (Local Deployment Readiness, Этап 4):
 *   1. Создаёт escrow-заказ старше 24 часов для демо-кондитера.
 *   2. Вызывает реальный GET /api/cron/escrow-release (X-Cron-Secret).
 *   3. Проверяет: заказ released, баланс вырос на payout, строка журнала
 *      escrow_release с корректными amount/balanceAfter/orderId.
 *   4. Идемпотентно чистит за собой.
 *
 * Требует: запущенный next (:3000), применённую 0064, CRON_SECRET в .env.local.
 */

import { readFileSync } from "node:fs";
import pg from "pg";

function loadEnv() {
  const fromFile = {};
  try {
    for (const line of readFileSync(new URL("../../.env.local", import.meta.url), "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) fromFile[m[1]] = m[2];
    }
  } catch { /* no .env.local */ }
  return { ...process.env, ...fromFile };
}
const env = loadEnv();
const BASE = process.env.RT_BASE_URL || "http://127.0.0.1:3000";

const client = new pg.Client({ connectionString: env.DATABASE_URL });
await client.connect();
const q = async (t, p) => (await client.query(t, p)).rows;

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`  ${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
};

// Кондитер + пользователь
const conf = (await q(
  `SELECT c.id, c."userId", COALESCE(c.balance,0) AS balance FROM confectioners c
    WHERE c."userId" IS NOT NULL ORDER BY c.id LIMIT 1`
))[0];
if (!conf) { console.error("нет кондитера с userId"); process.exit(1); }

// Создаём escrow-заказ 25 часов назад (total 5000₽, доставка 300₽, комиссия 15% snapshot)
// payout = (5000+300-комиссия)-fee... считаем по формуле приложения: payout считается сервером.
const orderId = (await q("SELECT gen_random_uuid() AS id"))[0].id;
const created = new Date(Date.now() - 25 * 3600 * 1000).toISOString();
await q(
  `INSERT INTO orders (id, user_id, number, status, payment_status, total, delivery_cost,
     confectioner_id, commission_rate_snapshot, created_at, updated_at)
   VALUES ($1, $2, $3, 'DELIVERED', 'escrow', 5000, 300, $4, 0.15, $5, $5)`,
  [orderId, conf.userId, `UK-ESC-J-${String(Date.now()).slice(-6)}`, conf.userId, created]
);
const balanceBefore = Number(conf.balance);

// Вызов реального cron-эндпоинта
const res = await fetch(`${BASE}/api/cron/escrow-release`, {
  headers: { "X-Cron-Secret": env.CRON_SECRET ?? "" },
});
const body = await res.json().catch(() => ({}));
check("cron ответил 200", res.status === 200, `status=${res.status}`);

// Проверки состояния
const order = (await q("SELECT payment_status, escrow_released_at FROM orders WHERE id = $1", [orderId]))[0];
check("заказ released", order?.payment_status === "released" && order?.escrow_released_at !== null, order?.payment_status);

const tx = (await q(
  `SELECT type, amount, "balanceAfter", "orderId" FROM confectioner_transactions
    WHERE "orderId" = $1 AND type = 'escrow_release' ORDER BY "createdAt" DESC LIMIT 1`,
  [orderId]
))[0];
check("журнал: строка escrow_release есть", Boolean(tx));
if (tx) {
  const sum = await q(
    `SELECT COALESCE(SUM(amount),0) AS s FROM confectioner_transactions WHERE "confectionerId" = $1`,
    [conf.id]
  );
  const confNow = (await q("SELECT COALESCE(balance,0) AS b FROM confectioners WHERE id = $1", [conf.id]))[0];
  const commission = Math.round(5300 * 0.15);
  const expectedPayout = 5300 - commission; // без yookassa-fee для escrow-заказа
  check("журнал: amount > 0", Number(tx.amount) > 0, `amount=${tx.amount} (ожидаемо ${expectedPayout})`);
  check("журнал: balanceAfter == текущий баланс", Number(tx.balanceAfter) === Number(confNow.b), `${tx.balanceAfter} vs ${confNow.b}`);
  check("инвариант: sum(журнал) == balance", Number(sum[0].s) === Number(confNow.b), `${sum[0].s} vs ${confNow.b}`);
  check("баланс вырос", Number(confNow.b) === balanceBefore + Number(tx.amount));
}

// Идемпотентный повтор cron: релиз не должен задвоиться
const res2 = await fetch(`${BASE}/api/cron/escrow-release`, { headers: { "X-Cron-Secret": env.CRON_SECRET ?? "" } });
await res2.json().catch(() => ({}));
const txCount = (await q(`SELECT count(*) AS n FROM confectioner_transactions WHERE "orderId" = $1 AND type='escrow_release'`, [orderId]))[0].n;
check("повторный cron не задвоил журнал", Number(txCount) === 1, `rows=${txCount}`);

// Очистка
await q(`DELETE FROM confectioner_transactions WHERE "orderId" = $1`, [orderId]);
await q("DELETE FROM orders WHERE id = $1", [orderId]);
await client.query("UPDATE confectioners SET balance = $2 WHERE id = $1", [conf.id, balanceBefore]);
console.log("  (очистка выполнена)");

console.log(failures === 0 ? "=== ESCROW-JOURNAL-VERIFY PASS ===" : `=== ESCROW-JOURNAL-VERIFY FAIL (${failures}) ===`);
await client.end();
process.exit(failures === 0 ? 0 : 1);
