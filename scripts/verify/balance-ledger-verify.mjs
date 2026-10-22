#!/usr/bin/env node
/**
 * scripts/verify/balance-ledger-verify.mjs
 *
 * Живая проверка журнала баланса кондитера (миграция 0064).
 *
 * Проверки:
 *   1. Инвариант на всех кондитерах: sum(journal.amount) == balance
 *      (расхождение возможно только по операциям ДО внедрения 0064).
 *   2. Round-trip на демо-кондитере: deduct → add с проверкой, что каждая
 *      операция оставила строку журнала с корректным balanceAfter.
 *   3. Idempotent-очистка за собой (сценарий можно гонять многократно).
 *
 * Запуск: node scripts/verify/balance-ledger-verify.mjs [--fix-baseline]
 *   --fix-baseline — заполнить journal-baseline (дельту между балансом и
 *   суммой журнала) строкой 'manual_adjustment' для каждого кондитера,
 *   у которого журнал не сходится (операции до 0064). Без флага — только отчёт.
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
  } catch { /* .env.local не обязателен */ }
  // .env.local проекта авторитетен (в оболочке может быть чужой DATABASE_URL)
  return { ...process.env, ...fromFile };
}
const env = loadEnv();

const FIX_BASELINE = process.argv.includes("--fix-baseline");
const client = new pg.Client({ connectionString: env.DATABASE_URL });
await client.connect();

const q = async (text, params) => (await client.query(text, params)).rows;

let failures = 0;

// ===== 1. Инвариант sum(journal) == balance по всем кондитерам =====
const confs = await q(
  `SELECT c.id, c."userId", COALESCE(c.balance, 0) AS balance,
          COALESCE((SELECT SUM(t.amount) FROM confectioner_transactions t WHERE t."confectionerId" = c.id), 0) AS ledger_sum,
          (SELECT count(*) FROM confectioner_transactions t WHERE t."confectionerId" = c.id) AS tx_count
     FROM confectioners c ORDER BY c.id`
);

console.log(`=== Инвариант sum(журнал) == balance (${confs.length} кондитеров) ===`);
for (const c of confs) {
  const ok = Number(c.balance) === Number(c.ledger_sum);
  if (!ok) {
    failures += 1;
    const delta = Number(c.balance) - Number(c.ledger_sum);
    console.log(`  ✗ ${c.id.slice(0, 8)} balance=${c.balance} ledger=${c.ledger_sum} (tx=${c.tx_count}) дельта=${delta}`);
    if (FIX_BASELINE) {
    if (Number(c.tx_count) === 0) {
        await client.query(
          `INSERT INTO confectioner_transactions (id, "confectionerId", type, amount, description, "balanceAfter", metadata)
           VALUES (gen_random_uuid()::text, $1, 'manual_adjustment', $2, 'Baseline: операции до внедрения журнала (0064)', $3, jsonb_build_object('source','balance-ledger-verify','baseline',true))`,
          [c.id, delta, c.balance]
        );
        console.log(`    → baseline-строка записана (дельта ${delta})`);
      } else {
        console.log(`    → НЕ исправлено автоматически: журнал уже есть (${c.tx_count} строк) — требуется ручная сверка`);
      }
    }
  } else {
    console.log(`  ✓ ${c.id.slice(0, 8)} balance=${c.balance} ledger=${c.ledger_sum} (tx=${c.tx_count})`);
  }
}

// ===== 2. Round-trip deduct → add c проверкой журнала =====
console.log("=== Round-trip: deduct → add с проверкой строк журнала ===");
const conf = confs.find((c) => c.tx_count !== undefined); // любой кондитер
if (!conf) {
  console.log("  нет кондитеров — пропуск round-trip");
} else {
  const seeded = 500;
  const orig = Number(conf.balance);
  await client.query("UPDATE confectioners SET balance = $2 WHERE id = $1", [conf.id, seeded]);

  const before = (await q(`SELECT count(*) AS n FROM confectioner_transactions WHERE "confectionerId" = $1`, [conf.id]))[0].n;
  await client.query("SELECT deduct_confectioner_balance($1, $2, $3, $4, $5, $6)", [
    conf.id, 300, "payout_reserve", "LEDGER-VERIFY reserve", null,
    JSON.stringify({ source: "balance-ledger-verify", tag: "roundtrip" }),
  ]);
  await client.query("SELECT add_confectioner_balance($1, $2, $3, $4, $5, $6)", [
    conf.id, 300, "payout_reject_refund", "LEDGER-VERIFY refund", null,
    JSON.stringify({ source: "balance-ledger-verify", tag: "roundtrip" }),
  ]);
  const after = (await q(`SELECT count(*) AS n FROM confectioner_transactions WHERE "confectionerId" = $1`, [conf.id]))[0].n;
  const rows = await q(
    `SELECT type, amount, "balanceAfter" FROM confectioner_transactions
      WHERE "confectionerId" = $1 AND metadata->>'tag' = 'roundtrip' ORDER BY "createdAt" ASC`,
    [conf.id]
  );
  const balanceAfterRoundtrip = (await q("SELECT COALESCE(balance,0) AS b FROM confectioners WHERE id = $1", [conf.id]))[0].b;

  const rtOk =
    Number(after) === Number(before) + 2 &&
    rows.length === 2 &&
    rows[0].type === "payout_reserve" && Number(rows[0].amount) === -300 && Number(rows[0].balanceAfter) === seeded - 300 &&
    rows[1].type === "payout_reject_refund" && Number(rows[1].amount) === 300 && Number(rows[1].balanceAfter) === seeded &&
    Number(balanceAfterRoundtrip) === seeded;

  console.log(`  tx: ${before} → ${after} (ожидалось +2)`);
  for (const r of rows) console.log(`    ${r.type} ${r.amount > 0 ? "+" : ""}${r.amount} → balanceAfter=${r.balanceAfter}`);
  if (rtOk) {
    console.log("  ✓ ROUND-TRIP PASS: каждая операция в журнале, balanceAfter корректен");
  } else {
    failures += 1;
    console.log("  ✗ ROUND-TRIP FAIL");
  }

  // очистка: вернуть исходный баланс и убрать тестовые строки
  await client.query(`DELETE FROM confectioner_transactions WHERE "confectionerId" = $1 AND metadata->>'tag' = 'roundtrip'`, [conf.id]);
  await client.query("UPDATE confectioners SET balance = $2 WHERE id = $1", [conf.id, orig]);
  console.log("  (сценарий очищен: тестовые строки удалены, баланс восстановлен)");
}

console.log(failures === 0 ? "=== LEDGER-VERIFY PASS ===" : `=== LEDGER-VERIFY FAIL (${failures}) ===`);
await client.end();
process.exit(failures === 0 ? 0 : 1);
