#!/usr/bin/env node
/**
 * probe-direct-settlement-guard.mjs — Этап 1 (прямой расчёт), guard 0103.
 *
 * ЭМПИРИЧЕСКОЕ ДОКАЗАТЕЛЬСТВО на реальной БД (всё внутри ОДНОЙ транзакции
 * с финальным ROLLBACK — данные НЕ сохраняются). Дополняет статическое
 * доказательство scripts/verify/direct-settlement-isolation.mjs (I1–I8):
 * статика показывает, что код прямого контура не вызывает финансовые
 * машины платформы; этот зонд показывает, что ДАЖЕ ЕСЛИ легаси-писатели
 * (webhook, крон escrow-release, RPC, ручные UPDATE) доберутся до прямого
 * заказа в БД — guard-триггер 0103 делает это невозможным, а легаси-путь
 * для yookassa-заказов сохранён без изменений.
 *
 *   D1  INSERT: прямой заказ не может создаваться в escrow/released.
 *   D2  UPDATE: прямой заказ не может быть переведён в escrow/released
 *       никаким писателем (BEFORE-триггер — общий для всех путей);
 *       обычные статусы прямого заказа меняются свободно.
 *   D3  Поля выплат/комиссий платформы на прямом заказе не выставляются
 *       (DIRECT_ORDER_NO_PAYOUT); повторная запись того же значения
 *       (изменения нет) — не блокируется.
 *   D4  Легаси-путь НЕ сломан: yookassa-заказ свободно проходит
 *       pending→escrow→released; легаси-триггер orders_release_escrow
 *       (AFTER UPDATE OF status → DELIVERED, SECURITY DEFINER) для
 *       yookassa-заказа с escrow_accounts 'held' планирует release_scheduled_at.
 *   D5  Прямой заказ и легаси-эскроу-машина: переход DELIVERED будит
 *       легаси-триггер, но для прямого заказа escrow_accounts ПУСТ —
 *       триггер matched 0 строк (безвредный no-op), финансовые журналы
 *       платформы не меняются.
 *   D6  direct_payments: жизненный цикл статусов CHECK-констрейнта
 *       (mark_paid → payment_claimed → confirmed; reject → awaiting_payment);
 *       мусорный статус отвергается.
 *   D7  Конфигурация защиты: триггер trg_orders_direct_money_guard —
 *       BEFORE INSERT OR UPDATE, включён ('O'), функция-гвард —
 *       SECURITY INVOKER (никаких привилегированных обходов).
 *   D8  ДЕФЕКТ-ФИКС 2026-12-10: инвариант при ЛЮБОМ изменении строки —
 *       смена payment_method на 'direct' у заказа, уже висящего в
 *       escrow/released (статус не меняется), теперь запрещена; выход
 *       из аномалии (перевод статуса в валидное прямое значение или
 *       смена метода с direct на легаси) не заблокирован.
 *
 * Финансовые инварианты: count/sum financial_ledger и
 * confectioner_transactions не меняются на протяжении всего зонда.
 *
 * Запуск: node scripts/db/probe-direct-settlement-guard.mjs
 */
import { createRequire } from "node:module";
import crypto from "node:crypto";
const require = createRequire(import.meta.url);
const { Client } = require("pg");

const client = new Client({ host: "127.0.0.1", port: 54329, user: "postgres", database: "conditera" });

let pass = 0;
let fail = 0;
const failures = [];

function expect(cond, label, detail) {
  if (cond) {
    pass++;
    console.log(`  PASS  ${label}`);
  } else {
    fail++;
    console.log(`  FAIL  ${label}`);
    if (detail) console.log(`        :: ${detail}`);
    failures.push({ label, detail });
  }
}

async function one(sql, params) {
  const r = await client.query(sql, params || []);
  return r.rows[0];
}

/** Ожидаемый RAISE: под SAVEPOINT; транзакция восстанавливается после ошибки. */
async function expectRaise(fn) {
  await client.query("SAVEPOINT neg");
  try {
    await fn();
    await client.query("ROLLBACK TO SAVEPOINT neg");
    return { raised: false, message: "" };
  } catch (e) {
    await client.query("ROLLBACK TO SAVEPOINT neg");
    return { raised: true, message: String(e.message || e) };
  }
}

async function moneyBaseline() {
  const r = await one(`
    SELECT
      (SELECT count(*)::int FROM public.financial_ledger) AS fl_rows,
      (SELECT COALESCE(sum(amount), 0)::text FROM public.financial_ledger) AS fl_sum,
      (SELECT count(*)::int FROM public.confectioner_transactions) AS ct_rows,
      (SELECT COALESCE(sum(amount), 0)::text FROM public.confectioner_transactions) AS ct_sum`);
  return {
    fl_rows: Number(r.fl_rows), fl_sum: Number(r.fl_sum),
    ct_rows: Number(r.ct_rows), ct_sum: Number(r.ct_sum),
  };
}

try {
  await client.connect();
  console.log("Этап 1 (прямой расчёт) probe — guard 0103 (одна транзакция, финальный ROLLBACK)\n");
  await client.query("BEGIN");

  const base0 = await moneyBaseline();

  // ============================ ФИКСТУРЫ ============================
  const uOwner = crypto.randomUUID();
  const uCustomer = crypto.randomUUID();
  await client.query(
    `INSERT INTO auth.users (id, aud, role, email) VALUES
       ($1, 'authenticated', 'authenticated', 'probe-ds-owner@test.local'),
       ($2, 'authenticated', 'authenticated', 'probe-ds-customer@test.local')`,
    [uOwner, uCustomer]
  );
  await client.query(
    `INSERT INTO public.profiles (id, email) VALUES ($1, $2), ($3, $4)
     ON CONFLICT (id) DO NOTHING`,
    [uOwner, "probe-ds-owner@test.local", uCustomer, "probe-ds-customer@test.local"]
  );

  async function createOrder({ method, paymentStatus = "pending" }) {
    const id = crypto.randomUUID();
    await client.query(
      `INSERT INTO public.orders (id, number, user_id, confectioner_id, subtotal, total, status, payment_status, payment_method)
       VALUES ($1, $2, $3, $4, 200000, 200000, 'PENDING', $5, $6)`,
      [id, `DS-PROBE-${id.slice(0, 8)}`, uCustomer, uOwner, paymentStatus, method]
    );
    return id;
  }

  // ============================ D1: INSERT-гвард ============================
  console.log("\nD1. INSERT: прямой заказ не может создаваться в escrow/released");
  {
    const rEscrow = await expectRaise(() =>
      createOrder({ method: "direct", paymentStatus: "escrow" }));
    expect(rEscrow.raised && rEscrow.message.includes("DIRECT_ORDER_NO_PLATFORM_MONEY"),
      "D1: INSERT direct + payment_status='escrow' → RAISE DIRECT_ORDER_NO_PLATFORM_MONEY",
      rEscrow.message);
    const rReleased = await expectRaise(() =>
      createOrder({ method: "direct", paymentStatus: "released" }));
    expect(rReleased.raised && rReleased.message.includes("DIRECT_ORDER_NO_PLATFORM_MONEY"),
      "D1: INSERT direct + payment_status='released' → RAISE DIRECT_ORDER_NO_PLATFORM_MONEY",
      rReleased.message);
    const direct = await createOrder({ method: "direct", paymentStatus: "pending" });
    const row = await one(`SELECT payment_method, payment_status FROM public.orders WHERE id = $1`, [direct]);
    expect(row?.payment_method === "direct" && row?.payment_status === "pending",
      "D1: контроль — прямой заказ в 'pending' создаётся свободно");
  }

  // ============================ D2: UPDATE-гвард ============================
  console.log("\nD2. UPDATE: перевод прямого заказа в escrow/released невозможен никаким писателем");
  {
    const direct = await createOrder({ method: "direct" });
    const rE = await expectRaise(() =>
      client.query(`UPDATE public.orders SET payment_status = 'escrow' WHERE id = $1`, [direct]));
    expect(rE.raised && rE.message.includes("DIRECT_ORDER_NO_PLATFORM_MONEY"),
      "D2: UPDATE direct → 'escrow' → RAISE (webhook/крон/ручной UPDATE не исключение)",
      rE.message);
    const rR = await expectRaise(() =>
      client.query(`UPDATE public.orders SET payment_status = 'released' WHERE id = $1`, [direct]));
    expect(rR.raised && rR.message.includes("DIRECT_ORDER_NO_PLATFORM_MONEY"),
      "D2: UPDATE direct → 'released' → RAISE", rR.message);
    // Без изменения значения (NEW = OLD) — гвард молчит (аддитивность, не «залипание»)
    await client.query(`UPDATE public.orders SET payment_status = 'pending', status = 'CONFIRMED' WHERE id = $1`, [direct]);
    await client.query(`UPDATE public.orders SET payment_status = 'pending' WHERE id = $1`, [direct]);
    const row = await one(`SELECT payment_status FROM public.orders WHERE id = $1`, [direct]);
    expect(row?.payment_status === "pending",
      "D2: повторная запись того же значения (изменения нет) не блокируется");
    await client.query(`UPDATE public.orders SET payment_status = 'succeeded' WHERE id = $1`, [direct]);
    const row2 = await one(`SELECT payment_status FROM public.orders WHERE id = $1`, [direct]);
    expect(row2?.payment_status === "succeeded",
      "D2: обычная смена статуса прямого заказа (pending→succeeded после подтверждения) разрешена");
  }

  // ============================ D3: поля выплат/комиссий ============================
  console.log("\nD3. Поля выплат/комиссий платформы на прямом заказе не выставляются");
  {
    const direct = await createOrder({ method: "direct" });
    const fields = [
      ["payout_reserved_at", "now()"],
      ["payout_request_id", "'b0e5f8a0-0000-4000-8000-000000000000'::uuid"],
      ["payout_transferred_at", "now()"],
      ["escrow_released_at", "now()"],
      ["commission_rate_snapshot", "0.1500"],
    ];
    for (const [col, expr] of fields) {
      const r = await expectRaise(() =>
        client.query(`UPDATE public.orders SET ${col} = ${expr} WHERE id = $1`, [direct]));
      expect(r.raised && r.message.includes("DIRECT_ORDER_NO_PAYOUT"),
        `D3: ${col} на прямом заказе → RAISE DIRECT_ORDER_NO_PAYOUT`, r.message);
    }
  }

  // ============================ D4: легаси-путь НЕ сломан ============================
  console.log("\nD4. Легаси intact: yookassa-заказ проходит escrow→released; триггер DELIVERED планирует release");
  {
    const legacy = await createOrder({ method: "yookassa" });
    await client.query(`UPDATE public.orders SET payment_status = 'escrow' WHERE id = $1`, [legacy]);
    await client.query(
      `INSERT INTO public.escrow_accounts (order_id, held_amount, confectioner_amount, platform_amount, status)
       VALUES ($1, 200000, 180000, 20000, 'held')`, [legacy]);
    await client.query(`UPDATE public.orders SET status = 'DELIVERED' WHERE id = $1`, [legacy]);
    const esc = await one(
      `SELECT release_scheduled_at, status FROM public.escrow_accounts WHERE order_id = $1`, [legacy]);
    expect(esc?.status === "held" && esc?.release_scheduled_at !== null,
      "D4: легаси-триггер orders_release_escrow для yookassa+DELIVERED запланировал release_scheduled_at");
    expect(esc?.release_scheduled_at !== null &&
           new Date(esc.release_scheduled_at).getTime() > Date.now() + 6 * 24 * 3600 * 1000 &&
           new Date(esc.release_scheduled_at).getTime() <= Date.now() + 8 * 24 * 3600 * 1000,
      "D4: окно release_scheduled_at ≈ +7 дней (семантика 0016 сохранена)");
    await client.query(`UPDATE public.orders SET payment_status = 'released' WHERE id = $1`, [legacy]);
    const rel = await one(`SELECT payment_status FROM public.orders WHERE id = $1`, [legacy]);
    expect(rel?.payment_status === "released",
      "D4: UPDATE yookassa → 'released' разрешён (легаси-контур работает без изменений)");
  }

  // ============================ D5: прямой заказ vs легаси-машина ============================
  console.log("\nD5. Прямой заказ проходит DELIVERED — легаси-эскроу-машина остаётся пустой");
  {
    const direct = await createOrder({ method: "direct" });
    await client.query(`UPDATE public.orders SET payment_status = 'succeeded' WHERE id = $1`, [direct]);
    await client.query(`UPDATE public.orders SET status = 'DELIVERED' WHERE id = $1`, [direct]);
    const escRows = Number((await one(
      `SELECT count(*)::int AS n FROM public.escrow_accounts WHERE order_id = $1`, [direct])).n);
    expect(escRows === 0,
      "D5: у прямого заказа нет escrow_accounts (триггер сработал, но matched 0 строк — no-op)");
    const base = await moneyBaseline();
    expect(base.fl_rows === base0.fl_rows && base.fl_sum === base0.fl_sum,
      "D5: financial_ledger не изменился (0 строк, sum прежний)");
    expect(base.ct_rows === base0.ct_rows && base.ct_sum === base0.ct_sum,
      "D5: confectioner_transactions не изменился (платформа не участник расчёта)");
  }

  // ============================ D6: direct_payments жизненный цикл ============================
  console.log("\nD6. direct_payments: mark_paid → payment_claimed → confirmed; reject → awaiting_payment");
  {
    const direct = await createOrder({ method: "direct" });
    const dpId = crypto.randomUUID();
    await client.query(
      `INSERT INTO public.direct_payments (id, order_id, confectioner_user_id, amount, method, status, destination_snapshot, payment_purpose)
       VALUES ($1, $2, $3, 200000, 'bank_transfer', 'awaiting_payment', '{"bank_account":"40702810…","bank_name":"ПАО Test"}'::jsonb, 'Оплата заказа')`,
      [dpId, direct, uOwner]);
    const s0 = await one(`SELECT status, claim_attempts FROM public.direct_payments WHERE id = $1`, [dpId]);
    expect(s0?.status === "awaiting_payment" && s0?.claim_attempts === 0,
      "D6: стартовый статус awaiting_payment, claim_attempts=0");
    await client.query(
      `UPDATE public.direct_payments SET status = 'payment_claimed', claimed_at = now(), claim_attempts = claim_attempts + 1
        WHERE id = $1`, [dpId]);
    const s1 = await one(`SELECT status, claim_attempts FROM public.direct_payments WHERE id = $1`, [dpId]);
    expect(s1?.status === "payment_claimed" && s1?.claim_attempts === 1,
      "D6: mark_paid → payment_claimed (заказ ещё НЕ объявлен оплаченным автоматически)");
    // reject_claim: кондитер не подтвердил → назад на согласование
    await client.query(
      `UPDATE public.direct_payments SET status = 'awaiting_payment', rejected_at = now(), reject_reason = 'перевод не поступил'
        WHERE id = $1`, [dpId]);
    const s2 = await one(`SELECT status FROM public.direct_payments WHERE id = $1`, [dpId]);
    expect(s2?.status === "awaiting_payment",
      "D6: reject_claim → awaiting_payment (расхождение статусов — заказ остаётся на согласовании)");
    // повторная отметка и подтверждение кондитером
    await client.query(`UPDATE public.direct_payments SET status = 'payment_claimed', claim_attempts = claim_attempts + 1 WHERE id = $1`, [dpId]);
    await client.query(`UPDATE public.direct_payments SET status = 'confirmed', confirmed_at = now(), confirmed_by = $2 WHERE id = $1`, [dpId, uOwner]);
    const s3 = await one(`SELECT status FROM public.direct_payments WHERE id = $1`, [dpId]);
    expect(s3?.status === "confirmed",
      "D6: confirm кондитера → confirmed (только теперь production-гейты открываются)");
    const rBad = await expectRaise(() =>
      client.query(`UPDATE public.direct_payments SET status = 'escrow' WHERE id = $1`, [dpId]));
    expect(rBad.raised,
      "D6: эскроу-статус в direct_payments отвергается CHECK (платформенных статусов в контуре нет)",
      rBad.message);
  }

  // ============================ D7: конфигурация защиты ============================
  console.log("\nD7. Конфигурация: триггер включён, BEFORE INSERT OR UPDATE, гвард — INVOKER");
  {
    const t = await one(`
      SELECT tgenabled, pg_get_triggerdef(oid) AS def
        FROM pg_trigger
       WHERE tgrelid = 'public.orders'::regclass
         AND tgname = 'trg_orders_direct_money_guard' AND NOT tgisinternal`);
    expect(t?.tgenabled === "O", "D7: триггер trg_orders_direct_money_guard включён (tgenabled='O')");
    expect(/BEFORE INSERT OR UPDATE ON public\.orders/.test(t?.def || ""),
      "D7: перехват BEFORE INSERT OR UPDATE — единственная точка входа любого писателя",
      t?.def);
    const f = await one(`
      SELECT prosecdef FROM pg_proc WHERE proname = 'orders_direct_money_guard'`);
    expect(f?.prosecdef === false,
      "D7: orders_direct_money_guard — SECURITY INVOKER (нет привилегированного обхода)");
  }

  // ============================ D8: дефект-фикс — инвариант при любом изменении строки ============================
  console.log("\nD8. Смена payment_method на 'direct' у заказа в escrow/released запрещена (статус не меняется)");
  {
    // D8a: yookassa-заказ в escrow — попытка «переклеить» в direct
    const legacyA = await createOrder({ method: "yookassa" });
    await client.query(`UPDATE public.orders SET payment_status = 'escrow' WHERE id = $1`, [legacyA]);
    const rFlip = await expectRaise(() =>
      client.query(`UPDATE public.orders SET payment_method = 'direct' WHERE id = $1`, [legacyA]));
    expect(rFlip.raised && rFlip.message.includes("DIRECT_ORDER_NO_PLATFORM_MONEY"),
      "D8a: UPDATE yookassa(escrow) → payment_method='direct' (статус не менялся) → RAISE DIRECT_ORDER_NO_PLATFORM_MONEY",
      rFlip.message);
    // строка осталась легаси-escrow — не пострадала
    const rowA = await one(`SELECT payment_method, payment_status FROM public.orders WHERE id = $1`, [legacyA]);
    expect(rowA?.payment_method === "yookassa" && rowA?.payment_status === "escrow",
      "D8a: отказ атомарен — заказ остался yookassa+escrow (легаси-строка не повреждена)");

    // D8b: то же для released
    const legacyB = await createOrder({ method: "yookassa" });
    await client.query(`UPDATE public.orders SET payment_status = 'escrow' WHERE id = $1`, [legacyB]);
    await client.query(`UPDATE public.orders SET payment_status = 'released' WHERE id = $1`, [legacyB]);
    const rFlipB = await expectRaise(() =>
      client.query(`UPDATE public.orders SET payment_method = 'direct' WHERE id = $1`, [legacyB]));
    expect(rFlipB.raised && rFlipB.message.includes("DIRECT_ORDER_NO_PLATFORM_MONEY"),
      "D8b: UPDATE yookassa(released) → payment_method='direct' → RAISE", rFlipB.message);

    // D8c: выход из аномалии не заблокирован — легаси-строка свободно меняется в своём контуре
    await client.query(`UPDATE public.orders SET status = 'CONFIRMED' WHERE id = $1`, [legacyA]);
    const rowC = await one(`SELECT status FROM public.orders WHERE id = $1`, [legacyA]);
    expect(rowC?.status === "CONFIRMED",
      "D8c: легаси-заказ в escrow свободно проходит обычные UPDATE (guard его не трогает)");

    // D8d: смена метода direct → легаси у обычного прямого заказа не заблокирована (аддитивность)
    const direct = await createOrder({ method: "direct" });
    await client.query(`UPDATE public.orders SET payment_method = 'yookassa' WHERE id = $1`, [direct]);
    const rowD = await one(`SELECT payment_method FROM public.orders WHERE id = $1`, [direct]);
    expect(rowD?.payment_method === "yookassa",
      "D8d: смена payment_method direct → yookassa у обычного заказа разрешена (guard не отключает легаси)");

    // D8e: прямой заказ на валидном статусе проходит UPDATE с одновременной сменой метода
    const direct2 = await createOrder({ method: "direct" });
    await client.query(`UPDATE public.orders SET payment_method = 'direct', payment_status = 'succeeded' WHERE id = $1`, [direct2]);
    const rowE = await one(`SELECT payment_method, payment_status FROM public.orders WHERE id = $1`, [direct2]);
    expect(rowE?.payment_method === "direct" && rowE?.payment_status === "succeeded",
      "D8e: одновременные валидные изменения (method+status) не блокируются");
  }

  // ============================ Финальный финансовый инвариант ============================
  console.log("\nИнвариант зонда: платформенные финансовые журналы не изменены");
  {
    const fin = await moneyBaseline();
    expect(fin.fl_rows === base0.fl_rows && fin.fl_sum === base0.fl_sum &&
           fin.ct_rows === base0.ct_rows && fin.ct_sum === base0.ct_sum,
      "Итог: financial_ledger и confectioner_transactions — 0 дельта за весь зонд");
  }

  // ============================ КОНЕЦ ============================
  await client.query("ROLLBACK");
  console.log("\n──────────────────────────────────────────────");
  console.log("ROLLBACK выполнен — данные probe НЕ сохранены");
  console.log(`Итог: PASS=${pass} FAIL=${fail}`);
  if (fail === 0) {
    console.log("Все инварианты Этапа 1 подтверждены: прямой заказ не достигает");
    console.log("финансовых машин платформы ни одним путём записи в БД, легаси-контур yookassa работает без изменений.");
  } else {
    console.log("НАРУШЕНИЯ:");
    for (const f of failures) console.log(`  - ${f.label}`);
    process.exitCode = 1;
  }
} catch (e) {
  try { await client.query("ROLLBACK"); } catch {}
  console.error("PROBE FATAL:", e);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
