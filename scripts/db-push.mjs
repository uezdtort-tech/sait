#!/usr/bin/env bun
/**
 * scripts/db-push.mjs — `bun run db:push` (v2.1, единый путь миграций Supabase).
 *
 * Единый источник истины схемы — supabase/migrations/*.sql. Параллельные
 * описания схемы (ORM-эпоха) удалены; SQLite как хранилище данных
 * НЕ используется (это только контракт-заглушка упаковки песочницы).
 *
 * Поведение:
 *  1. Контракт упаковки (ВСЕГДА): гарантируем существование SQLite-файла по
 *     file:-URL или db/custom.db — его требует .zscripts/start.sh при
 *     упаковке деплоя; приложение этот файл в рантайме не использует.
 *  2. Миграции (если резолвится postgres-URL): DATABASE_URL берётся из
 *     process env, а если там платформенный плейсхолдер file:… — из
 *     .env/.env.local; при достижимости PostgreSQL схема применяется
 *     каноническим движком scripts/db/setup.mjs (SEED_MODE=none:
 *     compat auth/storage → supabase/migrations, идемпотентно, forward-only).
 *     Демо-данные — отдельно `bun run db:seed` (SEED_MODE=demo).
 *     БД недоступна → миграции пропускаются без падения (заглушка создана,
 *     exit 0) — контракт упаковки не ломается.
 *
 * История (deploy-fix, worklog «deploy-fix-round»): деплой-пайплайн платформы
 * (.zscripts/database-runtime-build.sh) и IDE-старт (.zscripts/dev.sh) вызывают
 * `bun run db:push`; устаревший ORM-клиент падал "command not found" (set -e) →
 * «Sorry, there was a problem deploying the code».
 */
import { spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const isPostgresUrl = (u) =>
  typeof u === "string" && /^postgres(ql)?:\/\//i.test(u.trim());

// ── Резолв postgres-URL: process env → .env → .env.local (локальный побеждает) ──
function readEnvFile(file) {
  const out = {};
  if (!existsSync(file)) return out;
  for (const rawLine of readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

function resolvePostgresUrl() {
  const raw = (process.env.DATABASE_URL || "").trim();
  if (isPostgresUrl(raw)) return { url: raw, source: "process env" };
  // платформенный плейсхолдер file:… или пусто → файлы (.env.local побеждает)
  const fileEnv = {
    ...readEnvFile(path.join(ROOT, ".env")),
    ...readEnvFile(path.join(ROOT, ".env.local")),
  };
  const fromFiles = (fileEnv.DATABASE_URL || "").trim();
  if (isPostgresUrl(fromFiles)) return { url: fromFiles, source: ".env/.env.local" };
  return { url: null, source: raw ? `process env (не postgres: ${raw.slice(0, 20)}…)` : "не задан" };
}

// ── Контракт упаковки: файл-заглушка (безопасно всегда) ──
function ensureStubFile() {
  const raw = (process.env.DATABASE_URL || "file:db/custom.db").trim();
  const file = raw.startsWith("file:") ? raw.slice("file:".length) : "db/custom.db";
  const abs = path.isAbsolute(file) ? file : path.join(ROOT, file);
  mkdirSync(path.dirname(abs), { recursive: true });
  // openSync с флагом "a" создаёт файл, если его нет, и не трогает существующий
  closeSync(openSync(abs, "a"));
  console.log(
    `[db:push] contract-stub ok: ${abs} (SQLite legacy-контракт; хранилище данных — PostgreSQL/Supabase)`
  );
}

// ── Миграции: ping → setup.mjs (compat + migrations, SEED_MODE=none) ──
async function applyMigrations() {
  const { url, source } = resolvePostgresUrl();
  if (!url) {
    console.log(`[db:push] миграции пропущены: postgres-URL не резолвится (${source})`);
    return 0;
  }
  const { Client } = await import("pg");
  const client = new Client({ connectionString: url, connectionTimeoutMillis: 3000 });
  try {
    await client.connect();
    await client.query("SELECT 1");
  } catch (err) {
    console.log(
      `[db:push] миграции пропущены: PostgreSQL недоступен (${source}, ${String(err.message)
        .split("\n")[0]
        .slice(0, 90)}) — контракт-заглушка создана, exit 0`
    );
    return 0;
  } finally {
    try {
      await client.end();
    } catch {
      /* noop */
    }
  }
  console.log(
    `[db:push] applying schema via scripts/db/setup.mjs (DATABASE_URL from ${source}, SEED_MODE=none)…`
  );
  const res = spawnSync("node", [path.join(ROOT, "scripts", "db", "setup.mjs")], {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url, SEED_MODE: process.env.SEED_MODE || "none" },
  });
  return res.status ?? 1;
}

ensureStubFile();
process.exit(await applyMigrations());
