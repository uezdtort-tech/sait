#!/usr/bin/env node
/** Быстрая сверка: что реально есть в БД conditera. */
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { Client } = require("pg");

const client = new Client({ host: "127.0.0.1", port: 54329, user: "postgres", database: "conditera" });

const q = async (label, sql) => {
  try {
    const r = await client.query(sql);
    console.log(`\n=== ${label} ===`);
    console.log(JSON.stringify(r.rows, null, 1).slice(0, 4000));
    return r.rows;
  } catch (e) {
    console.log(`\n=== ${label} === ERROR: ${e.message}`);
    return [];
  }
};

try {
  await client.connect();
  await q("databases", `SELECT datname FROM pg_database ORDER BY 1`);
  await q("schemas (non-system)", `SELECT schema_name FROM information_schema.schemata WHERE schema_name NOT IN ('pg_catalog','information_schema') ORDER BY 1`);
  await q("tables per schema", `SELECT table_schema, count(*)::int AS tables FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog','information_schema') GROUP BY 1 ORDER BY 1`);
  await q("public tables list", `SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY 1`);
  await q("schema_migrations count", `SELECT count(*)::int AS c FROM public.schema_migrations`);
  await q("search_path", "SHOW search_path");
} finally {
  await client.end();
}
