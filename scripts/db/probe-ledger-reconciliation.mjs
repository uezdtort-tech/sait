#!/usr/bin/env node
/** Эмпирический зонд: сверка миграционного журнала с фактической схемой живой БД (v2). */
import { createRequire } from "node:module";
import { readdirSync } from "node:fs";

const require = createRequire(import.meta.url);
const { Client } = require("pg");

const MIGRATIONS_DIR = "supabase/migrations";

const client = new Client({ host: "127.0.0.1", port: 54329, user: "postgres", database: "conditera" });

const q = async (label, sql) => {
  try {
    const r = await client.query(sql);
    console.log(`\n=== ${label} (${r.rows.length} rows) ===`);
    for (const row of r.rows) console.log(JSON.stringify(row));
    return r.rows;
  } catch (e) {
    console.log(`\n=== ${label} === ERROR: ${e.message}`);
    return [];
  }
};

const cols = (table) => `SELECT column_name, data_type, is_nullable, column_default
  FROM information_schema.columns
  WHERE table_schema='public' AND table_name='${table}'
  ORDER BY ordinal_position`;

try {
  await client.connect();

  // 1. Ledger contents
  const ledgerRows = await q("LEDGER (public.schema_migrations)", "SELECT filename FROM public.schema_migrations ORDER BY filename");
  const ledgerFiles = new Set(ledgerRows.map((r) => r.filename));

  // 2. Files on disk
  const diskFiles = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();

  const onDiskNotInLedger = diskFiles.filter((f) => !ledgerFiles.has(f));
  const inLedgerNotOnDisk = [...ledgerFiles].filter((f) => !diskFiles.includes(f));
  console.log(`\n=== RECONCILIATION ledger vs disk ===`);
  console.log(`ledger: ${ledgerFiles.size} | disk: ${diskFiles.length}`);
  console.log(`on disk, NOT in ledger: ${JSON.stringify(onDiskNotInLedger)}`);
  console.log(`in ledger, NOT on disk: ${JSON.stringify(inLedgerNotOnDisk)}`);

  // 3. Key tables/columns
  await q("TABLE addresses", cols("addresses"));
  await q("TABLE orders (address/geo columns)", `SELECT column_name, data_type, is_nullable FROM information_schema.columns
    WHERE table_schema='public' AND table_name='orders'
      AND (column_name ILIKE '%addr%' OR column_name ILIKE '%city%' OR column_name ILIKE '%zip%' OR column_name ILIKE '%post%'
           OR column_name ILIKE '%lat%' OR column_name ILIKE '%lon%' OR column_name ILIKE '%geo%' OR column_name ILIKE '%region%')
    ORDER BY ordinal_position`);
  await q("TABLE organization_verifications", cols("organization_verifications"));
  await q("npd tables", `SELECT table_schema, table_name FROM information_schema.tables WHERE table_name ILIKE '%npd%'`);
  await q("TABLE financial_ledger", cols("financial_ledger"));
  await q("TABLE confectioner_transactions", cols("confectioner_transactions"));
  await q("TABLE confectioners (money columns)", `SELECT column_name, data_type, is_nullable FROM information_schema.columns
    WHERE table_schema='public' AND table_name='confectioners'
      AND (column_name ILIKE '%bal%' OR column_name ILIKE '%escrow%' OR column_name ILIKE '%hold%' OR column_name ILIKE '%payout%')
    ORDER BY ordinal_position`);

  // 4. release_escrow_order body
  await q("FUNCTION release_escrow_order", `SELECT pg_get_functiondef(oid) AS def FROM pg_proc WHERE proname='release_escrow_order'`);

  // 5. Functions touching the three money contours (CTE to avoid aggregates in pg_get_functiondef)
  const pubFns = `WITH pub AS (
      SELECT p.oid, p.proname
      FROM pg_proc p
      WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f'
    )`;
  await q("Functions mentioning financial_ledger", `${pubFns}
    SELECT proname AS name, pg_get_function_identity_arguments(oid) AS args
    FROM pub WHERE pg_get_functiondef(oid) ILIKE '%financial_ledger%' ORDER BY name`);
  await q("Functions mentioning confectioner_transactions", `${pubFns}
    SELECT proname AS name, pg_get_function_identity_arguments(oid) AS args
    FROM pub WHERE pg_get_functiondef(oid) ILIKE '%confectioner_transactions%' ORDER BY name`);
  await q("Functions writing confectioners.balance (approx)", `${pubFns}
    SELECT proname AS name, pg_get_function_identity_arguments(oid) AS args
    FROM pub
    WHERE pg_get_functiondef(oid) ~* 'update confectioners|set balance|balance = balance'
    ORDER BY name`);

  // 6. Triggers touching money contours
  await q("Trigger functions touching money contours", `
    SELECT DISTINCT c.relname AS table_name, t.tgname, p.proname AS func_name
    FROM pg_trigger t
    JOIN pg_class c ON c.oid=t.tgrelid
    JOIN pg_proc p ON p.oid=t.tgfoid
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND NOT t.tgisinternal
      AND (pg_get_functiondef(p.oid) ILIKE '%financial_ledger%'
           OR pg_get_functiondef(p.oid) ILIKE '%confectioner_transactions%'
           OR pg_get_functiondef(p.oid) ~* 'set balance|balance = balance')
    ORDER BY table_name, tgname`);
} finally {
  await client.end();
}
