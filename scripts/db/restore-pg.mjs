#!/usr/bin/env node
/**
 * scripts/db/restore-pg.mjs — восстановление data-only бэкапа (backup-pg.mjs).
 *
 * Использование:
 *   node scripts/db/restore-pg.mjs --file backups/conditera-<ts>.sql --database conditera_backup_check
 *     [--verify]   — сверить число строк с манифестом
 *
 * Механика: COPY ... FROM stdin выполняется через pg-copy-streams (сервер
 * принимает данные по copy-каналу, простым query() это не работает).
 * Требование: СХЕМА целевой БД совпадает (миграции применены).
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
  } catch { /* нет .env.local */ }
  return { ...process.env, ...fromFile };
}
const env = loadEnv();

const args = process.argv.slice(2);
const valOf = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const FILE = valOf("--file");
const DATABASE = valOf("--database") ?? "conditera_backup_check";
const VERIFY = args.includes("--verify");

if (!FILE || !env.DATABASE_URL) {
  console.error("usage: node scripts/db/restore-pg.mjs --file <backup.sql> [--database <db>] [--verify]");
  process.exit(2);
}

const targetUrl = env.DATABASE_URL.replace(/\/[^/?]+(\?|$)/, `/${DATABASE}$1`);
const client = new pg.Client({ connectionString: targetUrl });
await client.connect();

console.log(`Восстановление ${FILE} → ${DATABASE}`);
const sql = readFileSync(FILE, "utf8");
const lines = sql.split("\n");

/** Выполнить COPY-блок: заголовок `COPY ... FROM stdin;` + данные до `\.` */
async function runCopy(headerLine, dataLines) {
  const copyStreams = await import("pg-copy-streams");
  const stream = client.query(copyStreams.from(headerLine));
  return new Promise((resolve, reject) => {
    stream.on("error", reject);
    stream.on("finish", () => resolve());
    stream.write(dataLines.join("\n") + (dataLines.length ? "\n" : ""));
    stream.end();
  });
}

let failures = 0;
try {
  const manifest = JSON.parse(readFileSync(`${FILE}.manifest.json`, "utf8"));
  const allTables = Object.keys(manifest.tables);

  // ЕДИНЫЙ TRUNCATE всех таблиц ДО загрузки: по-табличный TRUNCATE ... CASCADE
  // в алфавитном порядке стирал бы уже восстановленные зависимые таблицы
  // (TRUNCATE order_items CASCADE → каскадно очищает products и т.п.).
  // Один TRUNCATE со всеми таблицами + session_replication_role=replica —
  // безопасен независимо от FK-рёбер.
  const truncateList = allTables.map((t) => `public."${t}"`).join(", ");
  await client.query("BEGIN");
  await client.query("SET session_replication_role = replica");
  await client.query(`TRUNCATE ${truncateList} CASCADE`);
  console.log(`Очищено таблиц: ${allTables.length}`);

  const copyStreams = await import("pg-copy-streams");
  const lines = sql.split("\n");

  let copyHeader = null;
  let copyData = [];
  for (const line of lines) {
    if (copyHeader !== null) {
      if (line === "\\.") {
        const stream = client.query(copyStreams.from(copyHeader));
        await new Promise((resolve, reject) => {
          stream.on("error", reject);
          stream.on("finish", resolve);
          if (copyData.length) stream.write(copyData.join("\n") + "\n");
          stream.end();
        });
        copyHeader = null;
        copyData = [];
      } else {
        copyData.push(line);
      }
      continue;
    }
    if (line.startsWith("COPY ") && line.endsWith("FROM stdin;")) {
      copyHeader = line;
    }
  }
  await client.query("COMMIT");
} catch (e) {
  console.error("RESTORE FAILED:", e.message);
  await client.end();
  process.exit(1);
}

if (failures > 0) {
  console.error(`RESTORE FAILED (${failures} COPY-блоков с ошибками)`);
  await client.end();
  process.exit(1);
}
console.log("Дамп применён.");

if (VERIFY) {
  const manifest = JSON.parse(readFileSync(`${FILE}.manifest.json`, "utf8"));
  for (const [table, meta] of Object.entries(manifest.tables)) {
    const { rows } = await client.query(`SELECT count(*) AS n FROM public."${table}"`);
    const actual = Number(rows[0].n);
    const ok = actual === meta.rows;
    if (!ok) failures += 1;
    console.log(`  ${ok ? "✓" : "✗"} ${table}: ${actual}/${meta.rows}`);
  }
  console.log(failures === 0 ? "VERIFY PASS: все таблицы соответствуют манифесту" : `VERIFY FAIL (${failures})`);
  await client.end();
  process.exit(failures === 0 ? 0 : 1);
}

await client.end();
console.log("RESTORE OK");
