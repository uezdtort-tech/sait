#!/usr/bin/env node
/**
 * scripts/verify/ci-migrations-emul.mjs
 * Эмуляция CI-джобы «Migrations on clean PostgreSQL 17» на локальном embedded PG:
 *   свежая temp-БД → 0000_supabase_compat.sql → все supabase/migrations/*.sql (raw).
 * Соответствует пути CI: compat + ledger-мигратор с ON_ERROR_STOP=1 (pg simple
 * query protocol останавливается на первой ошибке, как psql ON_ERROR_STOP).
 * Использование: node scripts/verify/ci-migrations-emul.mjs [ci_emul]
 */
import { Client } from "pg";
import { readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const DB = process.argv[2] || "ci_emul";
const HOST = process.env.PGHOST || "localhost";
const PORT = Number(process.env.PGPORT || 54329);
const USER = process.env.PGUSER || "postgres";

/**
 * Dollar-quote-aware сплиттер (по мотивам scripts/apply-migrations.ts).
 * psql -f выполняет стейтменты ПО ОДНОМУ (autocommit) — batch-запрос через pg
 * оборачивает всё в неявную транзакцию и ломает ALTER TYPE ADD VALUE
 * («unsafe use of new value» в 0012). Эмуляция обязана соответствовать psql.
 */
function splitSqlStatements(sql) {
  const statements = [];
  let current = "";
  let i = 0;
  let inDollarQuote = null;
  while (i < sql.length) {
    const ch = sql[i];
    const next2 = sql.slice(i, i + 2);
    if (next2 === "--" && !inDollarQuote) {
      while (i < sql.length && sql[i] !== "\n") i++;
      continue;
    }
    if (next2 === "/*" && !inDollarQuote) {
      i += 2;
      while (i < sql.length && sql.slice(i, i + 2) !== "*/") i++;
      i += 2;
      continue;
    }
    if (ch === "$" && !inDollarQuote) {
      const m = sql.slice(i).match(/^\$[A-Za-z0-9_]*\$/);
      if (m) { current += m[0]; i += m[0].length; inDollarQuote = m[0]; continue; }
    }
    if (inDollarQuote && sql.slice(i, i + inDollarQuote.length) === inDollarQuote) {
      current += inDollarQuote; i += inDollarQuote.length; inDollarQuote = null; continue;
    }
    if (ch === "'" && !inDollarQuote) {
      current += ch; i++;
      while (i < sql.length) {
        current += sql[i];
        if (sql[i] === "'" && sql[i + 1] !== "'") { i++; break; }
        if (sql[i] === "'" && sql[i + 1] === "'") { current += sql[i + 1]; i += 2; continue; }
        i++;
      }
      continue;
    }
    if (ch === ";" && !inDollarQuote) {
      current = current.trim();
      if (current.length > 0) statements.push(current);
      current = ""; i++;
      continue;
    }
    current += ch; i++;
  }
  current = current.trim();
  if (current.length > 0) statements.push(current);
  return statements;
}

const admin = new Client({ host: HOST, port: PORT, user: USER, database: "postgres" });

async function main() {
  await admin.connect();
  // 0. Пересоздаём temp-БД с нуля (свежая vanilla-обстановка)
  await admin.query(`DROP DATABASE IF EXISTS "${DB}"`);
  await admin.query(`CREATE DATABASE "${DB}"`);
  await admin.end();

  const c = new Client({ host: HOST, port: PORT, user: USER, database: DB });
  await c.connect();

  // 1. Compat-слой (как в CI-шаге) — стейтменты по одному, как psql
  const compat = readFileSync(join(ROOT, "supabase/compat/0000_supabase_compat.sql"), "utf8");
  console.log("→ compat: 0000_supabase_compat.sql");
  for (const stmt of splitSqlStatements(compat)) await c.query(stmt);
  console.log("  ✓ compat применён");

  // search_path конвенция действует на НОВЫЕ сессии — переподключаемся
  await c.end();
  const m = new Client({ host: HOST, port: PORT, user: USER, database: DB });
  await m.connect();

  // 2. Raw-миграции по порядку (natural sort как в миграторе)
  const dir = join(ROOT, "supabase/migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort((a, b) => {
    const sa = parseInt(a, 10), sb = parseInt(b, 10);
    if (sa !== sb) return sa - sb;
    return a.localeCompare(b);
  });
  console.log(`→ миграций: ${files.length}`);
  // Ledger создаёт мигратор (01-apply-migrations.sh §0) ДО применения файлов
  await m.query(`CREATE TABLE IF NOT EXISTS public.schema_migrations (
    filename text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now())`);
  let applied = 0;
  let stmtTotal = 0;
  for (const f of files) {
    const sql = readFileSync(join(dir, f), "utf8");
    const stmts = splitSqlStatements(sql);
    try {
      for (const stmt of stmts) await m.query(stmt);
      applied++;
      stmtTotal += stmts.length;
    } catch (err) {
      console.error(`❌ МИГРАЦИЯ УПАЛА: ${f}: ${err.message.split("\n")[0]}`);
      await m.end();
      process.exit(1);
    }
  }
  console.log(`  ✓ применено raw-миграций: ${applied}/${files.length} (${stmtTotal} стейтментов)`);

  // 3. Проверки как в CI: ledger, RLS, write-paths
  const tab = await m.query("SELECT count(*)::int n FROM information_schema.tables WHERE table_schema='public'");
  const pol = await m.query("SELECT count(*)::int n FROM pg_policies WHERE schemaname='public'");
  console.log(`  таблиц public: ${tab.rows[0].n}, RLS-политик: ${pol.rows[0].n}`);

  const rls = await m.query(`DO $$
  DECLARE missing text := ''; t text;
  BEGIN
    FOR t IN SELECT unnest(ARRAY['app_error_events','app_incidents','app_incident_history','ops_tasks','orders','payments','recipe_purchases','inventory_items'])
    LOOP
      IF NOT EXISTS (SELECT 1 FROM pg_tables WHERE tablename = t AND schemaname = 'public' AND rowsecurity) THEN
        missing := missing || t || ' ';
      END IF;
    END LOOP;
    IF missing <> '' THEN RAISE EXCEPTION 'FAIL: RLS не включён для: %', missing; END IF;
  END $$;`);
  console.log("  ✓ RLS sanity OK");

  const wp = await m.query(`DO $$
  DECLARE t text; has_write boolean; offenders text := '';
  BEGIN
    FOR t IN SELECT unnest(ARRAY['inventory_items','stock_movements','recipe_purchases','recipes','recipe_marketplace','financial_ledger'])
    LOOP
      SELECT count(*) > 0 INTO has_write FROM information_schema.role_table_grants
        WHERE table_schema='public' AND table_name = t AND grantee IN ('anon','authenticated')
        AND privilege_type IN ('INSERT','UPDATE','DELETE');
      IF has_write THEN offenders := offenders || t || ' '; END IF;
    END LOOP;
    IF offenders <> '' THEN RAISE EXCEPTION 'FAIL: write-grants для клиентских ролей у: %', offenders; END IF;
  END $$;`);
  console.log("  ✓ write-path closures OK");

  // 4. Критические таблицы (финальная проверка мигратора 01-apply-migrations.sh)
  const CRITICAL = ["profiles","user_roles","products","product_categories","orders","order_items","confectioners","audit_log","fillings","builder_config","site_settings","cms_pages","confectioner_transactions","payments","refunds","inventory_items","inventory_movements","inventory_write_offs","chat_channels","oauth_identity_links","user_consent_events","schema_migrations"];
  const missing = [];
  for (const t of CRITICAL) {
    const r = await m.query("SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=$1", [t]);
    if (r.rowCount === 0) missing.push(t);
  }
  if (missing.length) {
    console.error("  ❌ отсутствуют критические таблицы:", missing.join(", "));
    await m.end();
    process.exit(1);
  }
  console.log(`  ✓ критические таблицы (${CRITICAL.length}): все на месте`);

  await m.end();

  // 4. Убираем temp-БД
  const cleanup = new Client({ host: HOST, port: PORT, user: USER, database: "postgres" });
  await cleanup.connect();
  await cleanup.query(`DROP DATABASE IF EXISTS "${DB}"`);
  await cleanup.end();
  console.log("✅ Эмуляция CI-миграций прошла (temp-БД удалена)");
}

main().catch(async (e) => {
  console.error("❌", e.message);
  process.exit(1);
});
