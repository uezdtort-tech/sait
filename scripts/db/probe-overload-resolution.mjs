#!/usr/bin/env node
/**
 * Зонд: резолюция перегрузки add_conference... add_confectioner_balance.
 * T1: 2-арг именованный вызов (как в src admin/payouts + payouts/request).
 * T2: 5-арг вызов с явным p_type (как задумано в 0038).
 * Фикстуры в транзакции, финальный ROLLBACK — БД не меняется.
 */
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { Client } = require("pg");

const client = new Client({ host: "127.0.0.1", port: 54329, user: "postgres", database: "conditera" });

const insertConf = async (id) => {
  await client.query(
    `INSERT INTO public.confectioners (id, "userId", "businessName", slug, description, avatar, city, location, "legalInfo", balance, "totalEarnings", "updatedAt")
     VALUES ($1, gen_random_uuid()::text, 'Probe Conf', $2, '', '{}'::jsonb, 'Москва', '{}'::jsonb, '{}'::jsonb, 100, 0, now())
     ON CONFLICT (id) DO NOTHING`,
    [id, `probe_${id}`]
  );
};

try {
  await client.connect();

  // ---------- T1: 2-арг вызов ----------
  await client.query("BEGIN");
  const confA = "probe_conf_" + crypto.randomUUID().slice(0, 8);
  await insertConf(confA);
  let t1verdict;
  await client.query("SAVEPOINT sp_t1");
  try {
    const t1 = await client.query(
      `SELECT public.add_confectioner_balance(p_confectioner_id => $1::text, p_amount => $2::int)`,
      [confA, 5]
    );
    const jr = await client.query(
      `SELECT count(*)::int AS c FROM public.confectioner_transactions WHERE "confectionerId"=$1`,
      [confA]
    );
    t1verdict = `OK: new_balance=${t1.rows[0].add_confectioner_balance}, journal_rows=${jr.rows[0].c}`;
  } catch (e) {
    t1verdict = `ERROR ${e.code}: ${e.message}`;
    await client.query("ROLLBACK TO SAVEPOINT sp_t1");
  }
  console.log(`T1 (2-arg named call, as in src): ${t1verdict}`);
  await client.query("ROLLBACK");

  // ---------- T2: 5-арг вызов ----------
  await client.query("BEGIN");
  const confB = "probe_conf_" + crypto.randomUUID().slice(0, 8);
  await insertConf(confB);
  let t2verdict;
  const t2 = await client.query(
    `SELECT public.add_confectioner_balance(p_confectioner_id => $1::text, p_amount => $2::int, p_type => 'payout_reject_refund'::text, p_order_id => NULL::text, p_metadata => '{}'::jsonb)`,
    [confB, 7]
  );
  const t2rows = await client.query(
    `SELECT "type", amount, "balanceAfter" FROM public.confectioner_transactions WHERE "confectionerId" = $1`,
    [confB]
  );
  t2verdict = `OK: new_balance=${t2.rows[0].add_confectioner_balance}, journal_rows=${t2rows.rows.length}`;
  for (const r of t2rows.rows) t2verdict += ` | type=${r.type} amount=${r.amount} balanceAfter=${r.balanceAfter}`;
  console.log(`T2 (5-arg explicit call): ${t2verdict}`);
  await client.query("ROLLBACK");

  console.log("\nБД не изменена (ROLLBACK).");
} finally {
  await client.end();
}
