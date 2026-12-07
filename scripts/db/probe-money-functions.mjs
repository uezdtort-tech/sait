#!/usr/bin/env node
/** Дамп тел всех денежных функций (финансовый контур). */
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { Client } = require("pg");

const client = new Client({ host: "127.0.0.1", port: 54329, user: "postgres", database: "conditera" });

const q = (label, sql) => async () => {
  try {
    const r = await client.query(sql);
    console.log(`\n========== ${label} ==========\n`);
    for (const row of r.rows) console.log(row.def);
  } catch (e) {
    console.log(`\n========== ${label} ==========\nERROR: ${e.message}`);
  }
};

try {
  await client.connect();
  await q("record_financial_entry", "SELECT pg_get_functiondef(oid) AS def FROM pg_proc WHERE proname='record_financial_entry' AND pronamespace='public'::regnamespace")();
  await q("add_confectioner_balance (1-arg overload)", "SELECT pg_get_functiondef(oid) AS def FROM pg_proc WHERE proname='add_confectioner_balance' AND pronamespace='public'::regnamespace AND pg_get_function_identity_arguments(oid)='p_confectioner_id text, p_amount integer'")();
  await q("add_confectioner_balance (5-arg overload)", "SELECT pg_get_functiondef(oid) AS def FROM pg_proc WHERE proname='add_confectioner_balance' AND pronamespace='public'::regnamespace AND pg_get_function_identity_arguments(oid)='p_confectioner_id text, p_amount integer, p_type text, p_order_id text, p_metadata jsonb'")();
  await q("deduct_confectioner_balance", "SELECT pg_get_functiondef(oid) AS def FROM pg_proc WHERE proname='deduct_confectioner_balance' AND pronamespace='public'::regnamespace AND pg_get_function_identity_arguments(oid)='p_confectioner_id text, p_amount integer, p_type text, p_order_id text, p_metadata jsonb'")();
  // financial_ledger constraints
  const cons = await client.query(`
    SELECT conname, pg_get_constraintdef(oid) AS def
    FROM pg_constraint WHERE conrelid='public.financial_ledger'::regclass ORDER BY conname`);
  console.log("\n========== financial_ledger constraints ==========\n");
  for (const r of cons.rows) console.log(r.conname, "::", r.def);
  const cons2 = await client.query(`
    SELECT conname, pg_get_constraintdef(oid) AS def
    FROM pg_constraint WHERE conrelid='public.confectioner_transactions'::regclass ORDER BY conname`);
  console.log("\n========== confectioner_transactions constraints ==========\n");
  for (const r of cons2.rows) console.log(r.conname, "::", r.def);
  // Row counts (historical obligations)
  const counts = await client.query(`
    SELECT 'financial_ledger' AS t, count(*)::int AS c FROM public.financial_ledger
    UNION ALL SELECT 'confectioner_transactions', count(*)::int FROM public.confectioner_transactions`);
  console.log("\n========== row counts ==========\n");
  for (const r of counts.rows) console.log(r.t, "=", r.c);
  const fl = await client.query(`SELECT entry_type, count(*)::int AS c FROM public.financial_ledger GROUP BY 1 ORDER BY 1`);
  console.log("\n========== financial_ledger entry_type distribution ==========\n");
  for (const r of fl.rows) console.log(r.entry_type, "=", r.c);
  const ct = await client.query(`SELECT "type", count(*)::int AS c FROM public.confectioner_transactions GROUP BY 1 ORDER BY 1`);
  console.log("\n========== confectioner_transactions type distribution ==========\n");
  for (const r of ct.rows) console.log(r.type, "=", r.c);
} finally {
  await client.end();
}
