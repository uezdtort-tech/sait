#!/usr/bin/env node
/**
 * scripts/db/backup-pg.mjs — логический data-only бэкап БД Conditera.
 *
 * Доктрина восстановления: СХЕМА — из миграций git (supabase/init-scripts/
 * 01-apply-migrations.sh или scripts/db/setup.mjs), ДАННЫЕ — из этого дампа
 * (COPY-формат PostgreSQL, бинарно точный по типам).
 *
 * Использование:
 *   node scripts/db/backup-pg.mjs --out backups/conditera-<ts>.sql
 *     [--gzip] [--exclude-table storage.objects]
 *
 * Формат дампа:
 *   BEGIN; / SET session_replication_role = replica;   (отключение FK-триггеров)
 *   TRUNCATE ...  (таблицы с данными, при restore в непустую БД)
 *   COPY public.<table> (<cols>) FROM stdin; ... \.   (данные каждой таблицы)
 *   COMMIT;
 *   + манифест (таблица → строк, контрольная сумма данных) в конце файла
 *     и отдельным <file>.manifest.json.
 *
 * Секреты: DATABASE_URL читается из .env.local/окружения, в дамп не попадает.
 */

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, basename } from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import pg from "pg";

function loadEnv() {
  const fromFile = {};
  try {
    for (const line of readFileSync(new URL("../../.env.local", import.meta.url), "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) fromFile[m[1]] = m[2];
    }
  } catch { /* нет .env.local */ }
  return { ...process.env, ...fromFile };
}
const env = loadEnv();

// ── args ──────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const has = (n) => args.includes(n);
const valOf = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };

const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const OUT = valOf("--out") ?? `backups/conditera-${ts}.sql`;
const excludes = (valOf("--exclude-table") ?? "").split(",").map((s) => s.trim()).filter(Boolean);

if (!env.DATABASE_URL) {
  console.error("DATABASE_URL не задан (.env.local) — выход");
  process.exit(2);
}

const client = new pg.Client({ connectionString: env.DATABASE_URL });
await client.connect();

// Таблицы public-схемы с числом строк
const { rows: tables } = await client.query(`
  SELECT c.relname AS name, c.reltuples::bigint AS est_rows
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind = 'r'
   ORDER BY c.relname
`);

const includeTables = [];
for (const t of tables) {
  if (excludes.includes(`public.${t.name}`)) continue;
  includeTables.push(t.name);
}

// Колонки каждой таблицы (в физическом порядке — COPY без списка колонок
// зависит от порядка; указываем явно для устойчивости)
const parts = [];
const manifest = { createdAt: new Date().toISOString(), database: "conditera", tables: {} };

parts.push(`-- Conditera data-only backup (COPY format)`);
parts.push(`-- created: ${manifest.createdAt}`);
parts.push(`-- restore doctrine: schema from migrations, data from this file`);
parts.push(`BEGIN;`);
parts.push(`SET session_replication_role = replica;`);

let totalRows = 0;
for (const name of includeTables) {
  // generated-колонки (tsvector и пр.) COPY не принимает — исключаем
  const { rows: cols } = await client.query(
    `SELECT column_name FROM information_schema.columns
      WHERE table_schema='public' AND table_name=$1 AND is_generated='NEVER'
      ORDER BY ordinal_position`,
    [name]
  );
  const colList = cols.map((c) => `"${c.column_name}"`).join(", ");
  const copySql = `COPY public."${name}" (${colList}) TO STDOUT`;
  const hash = createHash("sha256");
  let rowCount = 0;

  // COPY TO STDOUT через pg-copy-streams (node-pg не поддерживает COPY из query())
  const copyStreams = await import("pg-copy-streams");
  const stream = client.query(copyStreams.to(copySql));
  const chunks = [];
  stream.on("data", (c) => { chunks.push(c); hash.update(c); });
  await new Promise((resolve, reject) => { stream.on("end", resolve); stream.on("error", reject); });
  const tableData = Buffer.concat(chunks).toString("utf8");
  rowCount = tableData ? tableData.split("\n").length - (tableData.endsWith("\n") ? 1 : 0) : 0;
  totalRows += rowCount;

  if (rowCount > 0) {
    parts.push(`-- table: public.${name} (${rowCount} rows)`);
    parts.push(`COPY public."${name}" (${colList}) FROM stdin;`);
    // COPY TO STDOUT уже завершает данные \n — убираем, join("\n") добавит ровно один
    parts.push(tableData.replace(/\n$/, ""));
    parts.push(`\\.`);
  }

  manifest.tables[name] = { rows: rowCount, sha256: hash.digest("hex").slice(0, 16) };
  console.log(`  ${name}: ${rowCount} rows`);
}

// ВАЖНО: TRUNCATE в дамп НЕ пишется — каскад (TRUNCATE a CASCADE) стирал бы
// уже восстановленные зависимые таблицы. Очистку делает restore-pg ОДНИМ
// общим TRUNCATE до загрузки (см. Local Deployment readiness).

parts.push(`COMMIT;`);
parts.push(`-- END OF BACKUP (${totalRows} rows total)`);

mkdirSync(dirname(OUT), { recursive: true });
const content = parts.join("\n");
writeFileSync(OUT, content, "utf8");
manifest.totalRows = totalRows;
manifest.file = basename(OUT);
manifest.sha256 = createHash("sha256").update(content).digest("hex");
writeFileSync(`${OUT}.manifest.json`, JSON.stringify(manifest, null, 2), "utf8");

console.log(`\nБэкап: ${OUT} (${totalRows} строк, ${includeTables.length} таблиц)`);
console.log(`Манифест: ${OUT}.manifest.json`);
console.log(`SHA-256 файла: ${manifest.sha256.slice(0, 16)}…`);
await client.end();
