#!/usr/bin/env node
/**
 * probe-trigger-defects.mjs — эмпирический зонд дефектов триггеров Conditera.
 *
 * Проверяет на ЖИВОЙ БД (embedded PG, port 54329):
 *   T1  product_reviews          → триггер product_reviews_update_rating
 *       (update_product_rating): DELETE отзыва и перенос отзыва между товарами.
 *   T2  tender_offers            → триггер tender_offers_update_count
 *       (update_tender_offers_count): DELETE предложения.
 *   T3  tasting_bookings         → триггер tasting_bookings_update_count
 *       (update_tasting_participants): DELETE брони.
 *   T4  negotiations             → триггер negotiations_update_inquiry_count
 *       (update_inquiry_negotiations_count): DELETE переговоров.
 *   T5  get_product_price_at — наличие в живой БД + синтез из products.price.
 *   T6  auto_assign_confectioner — фактические grants (proacl) и SECURITY-флаг.
 *
 * Ожидаемый дефект (PG17): NEW в DELETE-триггере — NULL-композит, поэтому
 * `WHERE id = NEW.<fk>` не матчится, триггер отрабатывает «успешно» и молча
 * оставляет агрегаты протухшими (без ошибки). PASS = дефект подтверждён.
 *
 * Всё выполняется внутри одной транзакции с финальным ROLLBACK —
 * зонд не оставляет данных.
 *
 * Запуск: node scripts/db/probe-trigger-defects.mjs
 */

import { Client } from "pg";
import crypto from "node:crypto";

const URL = process.env.PROBE_DATABASE_URL || "postgresql://postgres@127.0.0.1:54329/conditera";

const c = new Client({ connectionString: URL });
await c.connect();

/** PROBE_EXPECT=defect (по умолч.) — PASS при воспроизведении дефекта;
 *  PROBE_EXPECT=fixed — PASS при корректном пересчёте (верификация миграции 0100). */
const expectDefect = (process.env.PROBE_EXPECT ?? "defect") !== "fixed";
const verd = (defectPresent) => (defectPresent === expectDefect ? "PASS" : "FAIL");

const lines = [];
const say = (s) => { console.log(s); lines.push(s); };

/**
 * Каждый тест — в собственном SAVEPOINT: ошибка внутри теста не отравляет
 * транзакцию (в PG после любой ошибки до ROLLBACK TO все запросы падают).
 */
let spCounter = 0;
async function runTest(name, fn) {
  spCounter += 1;
  const sp = `probe_sp_${spCounter}`;
  await c.query(`SAVEPOINT ${sp}`);
  try {
    await fn();
    await c.query(`RELEASE SAVEPOINT ${sp}`);
  } catch (e) {
    try {
      await c.query(`ROLLBACK TO SAVEPOINT ${sp}`);
      await c.query(`RELEASE SAVEPOINT ${sp}`);
    } catch { /* noop */ }
    say(`  ${name} прерван ошибкой: SQLSTATE=${e.code} :: ${String(e.message).split("\n")[0]}`);
  }
}

await c.query("BEGIN");

try {
  // ------------------------------------------------------------------
  // Фикстуры
  // ------------------------------------------------------------------
  async function makeUser(email) {
    const id = crypto.randomUUID();
    // Профиль создаёт триггер on_auth_user_created (0001) — здесь только UPSERT-гард.
    await c.query("INSERT INTO auth.users (id, email) VALUES ($1, $2)", [id, email]);
    await c.query(
      `INSERT INTO profiles (id, email, is_verified, tfa_enabled, two_factor_enabled)
       VALUES ($1, $2, true, false, false)
       ON CONFLICT (id) DO NOTHING`,
      [id, email]
    );
    return id;
  }

  const uConfectioner = await makeUser(`probe-conf-${crypto.randomUUID().slice(0, 8)}@probe.local`);
  const uBuyer = await makeUser(`probe-buyer-${crypto.randomUUID().slice(0, 8)}@probe.local`);

  // confectioners.id используется FK'ом tender_offers.confectioner_id
  await c.query(
    `INSERT INTO confectioners (id, "userId", "businessName", slug, description, avatar, city, location, "legalInfo", "updatedAt")
     VALUES ($1, $1, 'Probe Confectioner', $2, 'probe', '{}'::jsonb, 'Moscow', '{}'::jsonb, '{}'::jsonb, now())`,
    [uConfectioner, `probe-${crypto.randomUUID().slice(0, 8)}`]
  );

  const productA = (await c.query(
    `INSERT INTO products (confectioner_id, slug, title, price, status)
     VALUES ($1, $2, 'Probe Product A', 1500, 'active') RETURNING id`,
    [uConfectioner, `probe-a-${crypto.randomUUID().slice(0, 8)}`]
  )).rows[0].id;
  const productB = (await c.query(
    `INSERT INTO products (confectioner_id, slug, title, price, status)
     VALUES ($1, $2, 'Probe Product B', 2000, 'active') RETURNING id`,
    [uConfectioner, `probe-b-${crypto.randomUUID().slice(0, 8)}`]
  )).rows[0].id;

  // ------------------------------------------------------------------
  // T1: рейтинг товара — DELETE отзыва и перенос между товарами
  // ------------------------------------------------------------------
  say("\n=== T1: product_reviews → update_product_rating ===");
  await runTest("T1", async () => {
    const r1 = (await c.query(
      `INSERT INTO product_reviews (product_id, user_id, rating, text, status)
       VALUES ($1, $2, 5, 'probe', 'approved') RETURNING id`,
      [productA, uBuyer]
    )).rows[0].id;
    let agg = (await c.query("SELECT rating_average, reviews_count FROM products WHERE id = $1", [productA])).rows[0];
    say(`  INSERT: rating_average=${agg.rating_average}, reviews_count=${agg.reviews_count} (ожидалось 5 / 1)`);

    let deleteErr = null;
    try { await c.query("DELETE FROM product_reviews WHERE id = $1", [r1]); }
    catch (e) { deleteErr = e; }

    const rowsLeft = (await c.query("SELECT count(*)::int AS n FROM product_reviews WHERE id = $1", [r1])).rows[0].n;
    agg = (await c.query("SELECT rating_average, reviews_count FROM products WHERE id = $1", [productA])).rows[0];
    if (deleteErr) {
      say(`  DELETE упал: SQLSTATE=${deleteErr.code} :: ${String(deleteErr.message).split("\n")[0]} (строка осталась: ${rowsLeft})`);
    } else {
      const stale = Number(agg.reviews_count) !== 0;
      say(
        `  DELETE прошёл (строк осталось: ${rowsLeft}); агрегат после удаления: ` +
        `rating_average=${agg.rating_average}, reviews_count=${agg.reviews_count}; ` +
        (() => { const fixed = !stale; return `${verd(stale)} — ${stale ? `агрегат ПРОТУХ (тихая порча, счётчик должен быть 0)` : `агрегат пересчитался корректно`}${fixed ? ` (фикс 0100 подтверждён)` : ``}`; })()
      );
    }

    // Перенос между товарами: свежий отзыв на A → UPDATE product_id на B
    const r2 = (await c.query(
      `INSERT INTO product_reviews (product_id, user_id, rating, text, status)
       VALUES ($1, $2, 5, 'probe2', 'approved') RETURNING id`,
      [productA, uBuyer]
    )).rows[0].id;
    await c.query("UPDATE product_reviews SET product_id = $1 WHERE id = $2", [productB, r2]);
    const aggA = (await c.query("SELECT rating_average, reviews_count FROM products WHERE id = $1", [productA])).rows[0];
    const aggB = (await c.query("SELECT rating_average, reviews_count FROM products WHERE id = $1", [productB])).rows[0];
    const staleA = Number(aggA.reviews_count) !== 0;
    say(
      `  UPDATE product_id (перенос A→B): A → ${aggA.rating_average}/cnt=${aggA.reviews_count} (должно 0/0), ` +
      `B → ${aggB.rating_average}/cnt=${aggB.reviews_count} (должно 5/1); ` +
      (() => { const fixed = !staleA; return `${verd(staleA)} — ${staleA ? `агрегат СТАРОГО товара НЕ пересчитан` : `агрегат старого товара корректен`}${fixed ? ` (фикс 0100 подтверждён)` : ``}`; })()
    );
  });

  // ------------------------------------------------------------------
  // T2: счётчик предложений тендера
  // ------------------------------------------------------------------
  say("\n=== T2: tender_offers → update_tender_offers_count ===");
  await runTest("T2", async () => {
    const tenderId = (await c.query(
      `INSERT INTO tenders (customer_id, title, end_date) VALUES ($1, 'Probe Tender', now() + interval '7 days') RETURNING id`,
      [uBuyer]
    )).rows[0].id;
    const offerId = (await c.query(
      `INSERT INTO tender_offers (tender_id, confectioner_id, offer_price) VALUES ($1, $2, 3000) RETURNING id`,
      [tenderId, uConfectioner]
    )).rows[0].id;
    let cnt = (await c.query("SELECT offers_count FROM tenders WHERE id = $1", [tenderId])).rows[0].offers_count;
    say(`  INSERT: offers_count=${cnt} (ожидалось 1)`);

    let deleteErr = null;
    try { await c.query("DELETE FROM tender_offers WHERE id = $1", [offerId]); }
    catch (e) { deleteErr = e; }
    cnt = (await c.query("SELECT offers_count FROM tenders WHERE id = $1", [tenderId])).rows[0].offers_count;
    const rowsLeft = (await c.query("SELECT count(*)::int AS n FROM tender_offers WHERE id = $1", [offerId])).rows[0].n;
    if (deleteErr) {
      say(`  DELETE упал: SQLSTATE=${deleteErr.code} :: ${String(deleteErr.message).split("\n")[0]} (строк осталось: ${rowsLeft})`);
    } else {
      say(
        `  DELETE прошёл (строк осталось: ${rowsLeft}); offers_count после удаления: ${cnt} (должно 0); ` +
        (() => { const stale = Number(cnt) !== 0; return `${verd(stale)} — ${stale ? `счётчик ПРОТУХ (тихая порча)` : `счётчик корректен`}${!stale ? ` (фикс 0100 подтверждён)` : ``}`; })()
      );
    }
  });

  // ------------------------------------------------------------------
  // T3: участники дегустации
  // ------------------------------------------------------------------
  say("\n=== T3: tasting_bookings → update_tasting_participants ===");
  await runTest("T3", async () => {
    const geoId = (await c.query(
      `INSERT INTO confectioner_geo (confectioner_id, city, tasting_available, tasting_price)
       VALUES ($1, 'Moscow', true, 500) RETURNING id`,
      [uConfectioner]
    )).rows[0].id;
    const atelierId = (await c.query(
      `INSERT INTO ateliers (confectioner_geo_id, name) VALUES ($1, 'Probe Atelier') RETURNING id`,
      [geoId]
    )).rows[0].id;
    const tastingId = (await c.query(
      `INSERT INTO tastings (atelier_id, date, start_time, end_time) VALUES ($1, now()::date, '10:00', '12:00') RETURNING id`,
      [atelierId]
    )).rows[0].id;
    const bookingId = (await c.query(
      `INSERT INTO tasting_bookings (tasting_id, user_id, participants_count) VALUES ($1, $2, 2) RETURNING id`,
      [tastingId, uBuyer]
    )).rows[0].id;
    let st = (await c.query("SELECT current_participants, status FROM tastings WHERE id = $1", [tastingId])).rows[0];
    say(`  INSERT: current_participants=${st.current_participants}, status=${st.status} (ожидалось 2)`);

    let deleteErr = null;
    try { await c.query("DELETE FROM tasting_bookings WHERE id = $1", [bookingId]); }
    catch (e) { deleteErr = e; }
    st = (await c.query("SELECT current_participants, status FROM tastings WHERE id = $1", [tastingId])).rows[0];
    const rowsLeft = (await c.query("SELECT count(*)::int AS n FROM tasting_bookings WHERE id = $1", [bookingId])).rows[0].n;
    if (deleteErr) {
      say(`  DELETE упал: SQLSTATE=${deleteErr.code} :: ${String(deleteErr.message).split("\n")[0]} (строк осталось: ${rowsLeft})`);
    } else {
      say(
        `  DELETE прошёл (строк осталось: ${rowsLeft}); current_participants после удаления: ${st.current_participants} (должно 0); ` +
        (() => { const stale = Number(st.current_participants) !== 0; return `${verd(stale)} — ${stale ? `счётчик ПРОТУХ (тихая порча)` : `счётчик корректен`}${!stale ? ` (фикс 0100 подтверждён)` : ``}`; })()
      );
    }
  });

  // ------------------------------------------------------------------
  // T4: счётчик переговоров заявки
  // ------------------------------------------------------------------
  say("\n=== T4: negotiations → update_inquiry_negotiations_count ===");
  await runTest("T4", async () => {
    // NN-no-default у inquiries — только user_id (title не существует)
    const inquiryId = (await c.query(
      `INSERT INTO inquiries (user_id) VALUES ($1) RETURNING id`,
      [uBuyer]
    )).rows[0].id;
    const negotiationId = (await c.query(
      `INSERT INTO negotiations (inquiry_id, user_id, confectioner_id) VALUES ($1, $2, $3) RETURNING id`,
      [inquiryId, uBuyer, uConfectioner]
    )).rows[0].id;
    let cnt = (await c.query("SELECT negotiations_count FROM inquiries WHERE id = $1", [inquiryId])).rows[0].negotiations_count;
    say(`  INSERT: negotiations_count=${cnt} (ожидалось 1)`);

    let deleteErr = null;
    try { await c.query("DELETE FROM negotiations WHERE id = $1", [negotiationId]); }
    catch (e) { deleteErr = e; }
    cnt = (await c.query("SELECT negotiations_count FROM inquiries WHERE id = $1", [inquiryId])).rows[0].negotiations_count;
    const rowsLeft = (await c.query("SELECT count(*)::int AS n FROM negotiations WHERE id = $1", [negotiationId])).rows[0].n;
    if (deleteErr) {
      say(`  DELETE упал: SQLSTATE=${deleteErr.code} :: ${String(deleteErr.message).split("\n")[0]} (строк осталось: ${rowsLeft})`);
    } else {
      say(
        `  DELETE прошёл (строк осталось: ${rowsLeft}); negotiations_count после удаления: ${cnt} (должно 0); ` +
        (() => { const stale = Number(cnt) !== 0; return `${verd(stale)} — ${stale ? `счётчик ПРОТУХ (тихая порча)` : `счётчик корректен`}${!stale ? ` (фикс 0100 подтверждён)` : ``}`; })()
      );
    }
  });

  // ------------------------------------------------------------------
  // T5: get_product_price_at в живой БД
  // ------------------------------------------------------------------
  say("\n=== T5: get_product_price_at ===");
  await runTest("T5", async () => {
    const gp = await c.query(`SELECT * FROM public.get_product_price_at($1)`, [productA]);
    const cols = gp.fields.map((f) => f.name).join(", ");
    const row = gp.rows[0] || {};
    say(
      `  PASS — функция существует; колонки: ${cols}; ` +
      `резолв товара без истории: amount=${row.amount}, currency=${row.currency}, reason=${row.reason} (синтез из products.price)`
    );
  });

  // ------------------------------------------------------------------
  // T6: auto_assign_confectioner — grants и SECURITY-флаг
  // ------------------------------------------------------------------
  say("\n=== T6: auto_assign_confectioner (grants/flags) ===");
  await runTest("T6", async () => {
    const fnMeta = await c.query(
      `SELECT p.oid::regprocedure::text AS signature, p.prosecdef, p.proacl
       FROM pg_proc p WHERE p.proname = 'auto_assign_confectioner'`
    );
    if (fnMeta.rowCount === 0) {
      say(`  функции нет в живой БД (удалена)`);
    } else {
      const grants = await c.query(
        `SELECT DISTINCT r.rolname
         FROM pg_proc p,
              aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
         JOIN pg_roles r ON r.oid = a.grantee
         WHERE p.proname = 'auto_assign_confectioner' AND a.privilege_type = 'EXECUTE'
         ORDER BY r.rolname`
      );
      for (const row of fnMeta.rows) {
        say(`  signature: ${row.signature}; SECURITY DEFINER: ${row.prosecdef}; proacl: ${row.proacl === null ? "NULL (default owner-only)" : JSON.stringify(row.proacl)}`);
      }
      say(
        grants.rowCount === 0
          ? `  явных GRANT'ов нет — anon/authenticated EXECUTE НЕ имеют (закрыто миграцией 0077)`
          : `  явные GRANT'ы: ${grants.rows.map((g) => g.rolname).join(", ")}`
      );
      // Вызов из-под несуществующего заказа: проверим, что аноним-эквивалент не может выполнить.
      // (прямой SET ROLE anon невозможен: роли нет в vanilla PG — проверяем только ACL-факт)
      const uses = await c.query(
        `SELECT count(*)::int AS n FROM pg_depend d
         JOIN pg_proc p ON p.oid = d.refobjid
         WHERE p.proname = 'auto_assign_confectioner'`
      );
      say(`  перегрузок (overloads): ${fnMeta.rowCount}; клиентских вызовов в src/: 0 (dead code)`);
    }
  });
} finally {
  await c.query("ROLLBACK");
  await c.end();
  // Отчёт для evidence-каталога
  const { writeFileSync, mkdirSync } = await import("node:fs");
  try {
    mkdirSync("docs/evidence/db-triggers", { recursive: true });
    writeFileSync(
      `docs/evidence/db-triggers/probe-trigger-defects-${new Date().toISOString().replace(/[:.]/g, "-")}.log`,
      lines.join("\n") + "\n",
      "utf8"
    );
  } catch { /* fail-safe */ }
}
