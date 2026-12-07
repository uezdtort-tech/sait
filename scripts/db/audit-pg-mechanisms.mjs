#!/usr/bin/env node
/**
 * audit-pg-mechanisms.mjs — системный аудит исполняемых механизмов PostgreSQL
 * проекта Conditera по ЖИВОЙ БД (не по файлам миграций).
 *
 * Разделы:
 *   A1  Триггеры уровня ROW с событием DELETE: у каких функций тело ссылается
 *       на NEW — и есть ли TG_OP-гард ('DELETE'). Кандидаты на дефект класса
 *       «NEW при DELETE» (см. 0100: на PG17 это тихая порча агрегатов).
 *   A2  RPC-поверхность PostgREST: все функции public-схемы, доступные
 *       anon/authenticated/public по EXECUTE, с флагом SECURITY DEFINER.
 *   A3  RLS-карта: public-таблицы без RLS, при том что 0002 выдал
 *       GRANT SELECT ON ALL TABLES TO anon/authenticated (PostgREST читает).
 *   A4  Верификация 0026: storage.buckets + RLS кондитеров.
 *
 * Отчёт печатается в консоль и дублируется в docs/evidence/db-triggers/.
 * Только SELECT — ничего не меняет.
 *
 * Запуск: node scripts/db/audit-pg-mechanisms.mjs
 */

import { Client } from "pg";
import { mkdirSync, appendFileSync } from "node:fs";

const URL = process.env.PROBE_DATABASE_URL || "postgresql://postgres@127.0.0.1:54329/conditera";

const c = new Client({ connectionString: URL });
await c.connect();

const lines = [];
const say = (s) => { console.log(s); lines.push(s); };

// ------------------------------------------------------------------
// A1: триггеры с DELETE-событием и NEW в теле
// ------------------------------------------------------------------
say("=== A1: ROW-триггеры с событием DELETE ===");
const trig = await c.query(`
  SELECT n.nspname AS schema, p.proname AS func, t.tgname, c.relname AS table,
         t.tgtype,
         (t.tgtype & 4) <> 0 AS on_insert,
         (t.tgtype & 8) <> 0 AS on_delete,
         (t.tgtype & 16) <> 0 AS on_update,
         pg_get_functiondef(p.oid) AS def
  FROM pg_trigger t
  JOIN pg_proc p ON p.oid = t.tgfoid
  JOIN pg_namespace n ON n.oid = p.pronamespace
  JOIN pg_class c ON c.oid = t.tgrelid
  WHERE NOT t.tgisinternal
    AND (t.tgtype & 1) <> 0   -- ROW
    AND (t.tgtype & 8) <> 0   -- DELETE
    AND n.nspname = 'public'
  ORDER BY p.proname, t.tgname
`);

const suspects = [];
const guarded = [];
const clean = [];
for (const row of trig.rows) {
  const def = row.def;
  const usesNew = /\bNEW\s*\./.test(def) || /\bNEW\b(?!\s*\.\s*\w)/.test(def.replace(/NEW\s*\.|OLD\s*\.|return|RETURN/g, ""));
  const refsNew = /\bNEW\b/.test(def);
  const hasDeleteGuard = /TG_OP\s*=\s*'DELETE'/.test(def) || /TG_OP\s*=\s*'DELETE'::text/.test(def) || /TG_OP[\s\S]{0,40}'DELETE'/.test(def);
  if (!refsNew) { clean.push(row); continue; }
  if (hasDeleteGuard) { guarded.push(row); continue; }
  suspects.push(row);
}

say(`  всего ROW-триггеров с DELETE-событием: ${trig.rowCount}`);
say(`  -- без NEW в теле (безопасно): ${clean.length}`);
say(`  -- с TG_OP-гардом ('DELETE'): ${guarded.length}`);
for (const r of guarded) say(`     guarded: ${r.func}() @ ${r.table}.${r.tgname}`);
say(`  -- КАНДИДАТЫ НА ДЕФЕКТ (NEW без DELETE-гарда): ${suspects.length}`);
for (const r of suspects) {
  say(`     SUSPECT: ${r.func}() @ ${r.schema}.${r.table} (${r.tgname}) events=[${r.on_insert ? "I" : ""}${r.on_insert ? "+" : ""}${r.on_update ? "U" : ""}${r.on_delete ? "+D" : ""}]`);
  // показать строки с NEW для ручной проверки
  for (const line of def.split("\n")) {
    if (/\bNEW\b/.test(line) && !/^\s*--/.test(line)) say(`       | ${line.trim()}`);
  }
}

// ------------------------------------------------------------------
// A2: RPC-поверхность PostgREST
// ------------------------------------------------------------------
say("\n=== A2: EXECUTE-доступ к функциям public (PostgREST RPC) ===");
const rpc = await c.query(`
  SELECT p.proname AS func, pg_get_function_identity_arguments(p.oid) AS args,
         p.prosecdef AS secdef,
         COALESCE(string_agg(
           CASE WHEN r.rolname = 'public' THEN 'PUBLIC' ELSE r.rolname END
           || '(' || a.privilege_type || ')', ', ' ORDER BY r.rolname), '') AS grantees
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  LEFT JOIN aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a ON true
  LEFT JOIN pg_roles r ON r.oid = a.grantee
  WHERE n.nspname = 'public'
  GROUP BY p.proname, args, p.prosecdef
  HAVING COALESCE(string_agg(CASE WHEN r.rolname IN ('anon','authenticated','public') THEN r.rolname END, ','), '') IS NOT NULL
  ORDER BY p.prosecdef DESC, p.proname
`);
const secdefExposed = rpc.rows.filter((r) => r.secdef);
const userdefExposed = rpc.rows.filter((r) => !r.secdef);
say(`  функций public, доступных anon/authenticated/PUBLIC: ${rpc.rowCount}`);
say(`  из них SECURITY DEFINER: ${secdefExposed.length}`);
for (const r of secdefExposed) {
  say(`     SECDEF: ${r.func}(${r.args}) → ${r.grantees}`);
}
say(`  SECURITY INVOKER (нормальный класс): ${userdefExposed.length}`);
for (const r of userdefExposed) say(`     invoker: ${r.func}(${r.args}) → ${r.grantees}`);

// ------------------------------------------------------------------
// A3: RLS-карта public-таблиц
// ------------------------------------------------------------------
say("\n=== A3: RLS-карта public-таблиц (PostgREST-доступность) ===");
const rls = await c.query(`
  SELECT c.relname AS tbl, c.relrowsecurity AS rls_on, c.relforcerowsecurity AS rls_force,
         (SELECT count(*) FROM pg_policy pol WHERE pol.polrelid = c.oid) AS policies
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r'
  ORDER BY c.relrowsecurity ASC, c.relname
`);
const noRls = rls.rows.filter((r) => !r.rls_on);
const withRls = rls.rows.filter((r) => r.rls_on);
const emptyPolicies = withRls.filter((r) => Number(r.policies) === 0);
say(`  таблиц public: ${rls.rowCount}; RLS включён: ${withRls.length}; БЕЗ RLS: ${noRls.length}`);
if (noRls.length) {
  for (const r of noRls) say(`     NO-RLS: ${r.tbl}`);
}
say(`  RLS включён, но 0 политик (полная блокировка для не-BYPASSRLS ролей): ${emptyPolicies.length}`);
for (const r of emptyPolicies) say(`     RLS-empty: ${r.tbl}`);

// GRANT-факт: какие роли могут SELECT из таблиц без RLS
const grants = await c.query(`
  SELECT c.relname AS tbl,
         COALESCE(string_agg(DISTINCT CASE WHEN r.rolname = 'public' THEN 'PUBLIC' ELSE r.rolname END, ', '), '') AS who
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) a ON true
  LEFT JOIN pg_roles r ON r.oid = a.grantee
  WHERE n.nspname = 'public' AND c.relkind = 'r'
    AND a.privilege_type = 'SELECT'
    AND r.rolname IN ('anon','authenticated','public')
    AND NOT c.relrowsecurity
  GROUP BY c.relname
  ORDER BY c.relname
`);
say(`  таблиц БЕЗ RLS, читаемых anon/authenticated (SELECT-грант): ${grants.rowCount}`);
for (const r of grants.rows) say(`     EXPOSED-READ: ${r.tbl} → ${r.who}`);

// ------------------------------------------------------------------
// A4: верификация 0026 (storage buckets + RLS кондитеров)
// ------------------------------------------------------------------
say("\n=== A4: миграция 0026 (storage buckets + confectioners RLS) ===");
try {
  const buckets = await c.query(`SELECT id, name, public FROM storage.buckets ORDER BY name`).catch(async () => {
    // compat-вариант: buckets может лежать в другой структуре
    return c.query(`SELECT id, name, CASE WHEN url IS NOT NULL THEN true ELSE false END AS public FROM storage.buckets ORDER BY name`);
  });
  say(`  storage.buckets: ${buckets.rowCount}`);
  for (const b of buckets.rows) say(`     bucket: ${b.name} (public=${b.public})`);
} catch (e) {
  say(`  storage.buckets недоступен: ${e.message.split("\n")[0]}`);
}
const confRls = await c.query(
  `SELECT relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname='public' AND relname='confectioners'`
);
say(`  confectioners RLS enabled: ${confRls.rows[0]?.relrowsecurity}`);
const confPol = await c.query(
  `SELECT polname AS policyname FROM pg_policy WHERE polrelid = 'public.confectioners'::regclass ORDER BY policyname`
);
say(`  confectioners policies: ${confPol.rows.map((r) => r.policyname).join(", ") || "(нет)"}`);

// ------------------------------------------------------------------
// A5: целостность агрегатов после 0100 (reconciliation-контроль)
// ------------------------------------------------------------------
say("\n=== A5: дрейф агрегатов (пост-0100 контроль) ===");
const drift = await c.query(`
  SELECT
    (SELECT count(*) FROM public.products p
      WHERE p.reviews_count <> (SELECT COUNT(*) FROM public.product_reviews r
                                WHERE r.product_id = p.id AND r.status='approved')
         OR p.rating_average IS DISTINCT FROM COALESCE((SELECT AVG(r.rating) FROM public.product_reviews r
                                                        WHERE r.product_id = p.id AND r.status='approved'), 0)) AS products,
    (SELECT count(*) FROM public.tenders t
      WHERE t.offers_count <> (SELECT COUNT(*) FROM public.tender_offers o WHERE o.tender_id = t.id)) AS tenders,
    (SELECT count(*) FROM public.tastings t
      WHERE t.current_participants <> COALESCE((SELECT SUM(b.participants_count) FROM public.tasting_bookings b
                                                WHERE b.tasting_id = t.id AND b.status IN ('pending','confirmed')), 0)) AS tastings,
    (SELECT count(*) FROM public.inquiries i
      WHERE i.negotiations_count <> (SELECT COUNT(*) FROM public.negotiations n WHERE n.inquiry_id = i.id)) AS inquiries
`);
const d = drift.rows[0];
say(`  drift: products=${d.products}, tenders=${d.tenders}, tastings=${d.tastings}, inquiries=${d.inquiries} (0 = чисто)`);

await c.end();

try {
  mkdirSync("docs/evidence/db-triggers", { recursive: true });
  appendFileSync(
    `docs/evidence/db-triggers/pg-mechanisms-audit-${new Date().toISOString().replace(/[:.]/g, "-")}.log`,
    lines.join("\n") + "\n",
    "utf8"
  );
} catch { /* fail-safe */ }
