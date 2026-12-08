#!/usr/bin/env node
/**
 * probe-inventory-reservations.mjs — Z-INV/0104 (резервирование сырья).
 *
 * ДОКАЗАТЕЛЬСТВО требуемого поведения на реальной БД (всё внутри ОДНОЙ
 * транзакции с финальным ROLLBACK — данные НЕ сохраняются):
 *
 *   S1  Заказ → резерв по snapshot; повтор запроса идемпотентен;
 *       недостаток сырья = ПОЛНЫЙ отказ (без частичного резерва).
 *   S2  Партия с заказом ПОГАШАЕТ резерв заказа при in_progress
 *       (суммарное удержание = потребность партии, а не заказ+партия).
 *   S3  Недостаток сырья = полный отказ перехода партии (статус planned).
 *   S4  Списание партии: погашение резерва + уменьшение остатка; повторное
 *       списание запрещено (идемпотентный replay); completed без списания
 *       запрещён; completed с активным резервом запрещён (аномалия).
 *   S5  Отмена партии БЕЗ списания восстанавливает резерв заказа;
 *       отмена заказа освобождает неиспользованное количество.
 *   S6  READY: незакрытая партия заказа (in_progress) блокирует переход.
 *   S7  Order-списание погашает резерв кумулятивно внутри 0081-RPC;
 *       повторная сигнатура = идемпотентный replay (двойной расход запрещён).
 *
 * Запуск: node scripts/db/probe-inventory-reservations.mjs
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

function sig(items) {
  const canon = items
    .map((i) => `${i.item_id}:${i.quantity}`)
    .sort()
    .join("|");
  return crypto.createHash("sha256").update(canon).digest("hex");
}

async function one(sql, params) {
  const r = await client.query(sql, params || []);
  return r.rows[0];
}

/**
 * Ожидаемый RAISE: выполняется под SAVEPOINT; после ошибки (или отсутствия
 * ошибки) транзакция восстанавливается ROLLBACK TO SAVEPOINT — сценарий
 * может продолжаться.
 */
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

async function activeHolds(itemId, holder) {
  // holder: {order_id} | {batch_id} | null (все)
  if (holder?.order_id || holder?.batch_id) {
    const cond = holder.order_id ? "order_id = $2" : "batch_id = $2";
    const r = await client.query(
      `SELECT COALESCE(SUM(reserved_qty), 0)::text AS held, count(*)::int AS rows
         FROM public.inventory_reservations
        WHERE inventory_item_id = $1 AND status = 'active' AND ${cond}`,
      [itemId, holder.order_id || holder.batch_id]
    );
    return { held: Number(r.rows[0].held), rows: r.rows[0].rows };
  }
  const r = await client.query(
    `SELECT COALESCE(SUM(reserved_qty), 0)::text AS held, count(*)::int AS rows
       FROM public.inventory_reservations
      WHERE inventory_item_id = $1 AND status = 'active'`,
    [itemId]
  );
  return { held: Number(r.rows[0].held), rows: r.rows[0].rows };
}

try {
  await client.connect();
  console.log("Z-INV/0104 probe — резервирование сырья (одна транзакция, финальный ROLLBACK)\n");
  await client.query("BEGIN");

  // ============================ ФИКСТУРЫ ============================
  const uOwner = crypto.randomUUID();
  const uCustomer = crypto.randomUUID();
  const uRival = crypto.randomUUID();
  await client.query(
    `INSERT INTO auth.users (id, aud, role, email) VALUES
       ($1, 'authenticated', 'authenticated', 'probe-owner@test.local'),
       ($2, 'authenticated', 'authenticated', 'probe-customer@test.local'),
       ($3, 'authenticated', 'authenticated', 'probe-rival@test.local')`,
    [uOwner, uCustomer, uRival]
  );
  await client.query(
    // профили могли уже быть созданы триггером handle_new_user на auth.users —
    // вставка идемпотентна
    `INSERT INTO public.profiles (id, email) VALUES ($1, $2), ($3, $4), ($5, $6)
     ON CONFLICT (id) DO NOTHING`,
    [uOwner, "probe-owner@test.local", uCustomer, "probe-customer@test.local", uRival, "probe-rival@test.local"]
  );

  const flour = crypto.randomUUID();
  const eggs = crypto.randomUUID();
  const sugar = crypto.randomUUID();
  await client.query(
    `INSERT INTO public.inventory_items (id, owner_id, name, quantity, unit, is_active) VALUES
       ($1, $2, 'Мука пшеничная (probe)', 10000, 'г', true),
       ($3, $2, 'Яйцо куриное (probe)', 10, 'шт', true),
       ($4, $2, 'Сахар (probe, опциональный)', 100, 'г', true)`,
    [flour, uOwner, eggs, sugar]
  );
  const rivalItem = crypto.randomUUID();
  await client.query(
    `INSERT INTO public.inventory_items (id, owner_id, name, quantity, unit, is_active)
     VALUES ($1, $2, 'Мука конкурента (probe)', 5, 'шт', true)`,
    [rivalItem, uRival]
  );

  const product = crypto.randomUUID();
  await client.query(
    `INSERT INTO public.products (id, confectioner_id, slug, title, price)
     VALUES ($1, $2, $3, 'Торт probe', 100000)`,
    [product, uOwner, `probe-${crypto.randomUUID().slice(0, 8)}`]
  );
  const recipe = crypto.randomUUID();
  await client.query(
    `INSERT INTO public.recipes (id, author_id, title, content)
     VALUES ($1, $2, 'Рецепт probe', 'x')`,
    [recipe, uOwner]
  );
  const card = crypto.randomUUID();
  await client.query(
    `INSERT INTO public.recipe_production_cards (id, owner_id, recipe_id, title, status)
     VALUES ($1, $2, $3, 'Карта probe', 'approved')`,
    [card, uOwner, recipe]
  );
  const cardVersion = crypto.randomUUID();
  await client.query(
    `INSERT INTO public.recipe_production_card_versions (id, card_id, version_no, snapshot)
     VALUES ($1, $2, 1, $3::jsonb)`,
    [
      cardVersion,
      card,
      JSON.stringify({
        card: { id: card, owner_id: uOwner, title: "Карта probe" },
        ingredients: [
          { inventory_item_id: flour, qty_per_unit: 300, unit: "г", waste_pct: 0, is_optional: false },
          { inventory_item_id: sugar, qty_per_unit: 60, unit: "г", waste_pct: 0, is_optional: true },
        ],
        approved_at: new Date().toISOString(),
      }),
    ]
  );

  async function createOrder({ status = "CONFIRMED", flourQty, eggsQty, owner = uOwner }) {
    const id = crypto.randomUUID();
    const ingredients = [];
    if (flourQty) ingredients.push({ name: "Мука", qty: flourQty, unit: "г", inventory_item_id: flour });
    if (eggsQty) ingredients.push({ name: "Яйцо", qty: eggsQty, unit: "шт", inventory_item_id: eggs });
    await client.query(
      `INSERT INTO public.orders (id, number, user_id, confectioner_id, subtotal, total, status, payment_status, payment_method, metadata)
       VALUES ($1, $2, $3, $4, 200000, 200000, $5, 'succeeded', 'cash', $6::jsonb)`,
      [
        id,
        `PROBE-${id.slice(0, 8)}`,
        uCustomer,
        owner === uOwner ? uOwner : owner,
        status,
        JSON.stringify({
          acceptance_snapshot: {
            schema_version: 1,
            snapshot_id: `probe-${id.slice(0, 8)}`,
            created_at: new Date().toISOString(),
            source: "probe",
            items: [
              {
                product_id: product,
                quantity: 2,
                ingredients,
              },
            ],
          },
        }),
      ]
    );
    await client.query(
      `INSERT INTO public.order_items (order_id, product_id, product_title, unit_price, quantity, total)
       VALUES ($1, $2, 'Торт probe', 100000, 2, 200000)`,
      [id, product]
    );
    return id;
  }

  async function createBatch({ orderId = null, plannedQty = 1 }) {
    const id = crypto.randomUUID();
    await client.query(
      `INSERT INTO public.recipe_production_batches (id, card_version_id, owner_id, order_id, planned_qty, planned_unit, status)
       VALUES ($1, $2, $3, $4, $5, 'шт', 'planned')`,
      [id, cardVersion, uOwner, orderId, plannedQty]
    );
    return id;
  }

  // ==================== S1: резерв заказа ====================
  console.log("S1. Заказ → PREPARING: резерв по snapshot; идемпотентность; полный отказ при недостатке");
  await client.query("SAVEPOINT s1");
  try {
    const order1 = await createOrder({ flourQty: 400, eggsQty: 2 });
    const r1 = await one("SELECT public.reserve_order_inventory($1::uuid, $2::uuid) AS r", [order1, uOwner]);
    expect(r1.r.reserved === true, "S1: резерв создан (reserved=true)", JSON.stringify(r1.r));
    const flourHolds1 = await activeHolds(flour, { order_id: order1 });
    expect(flourHolds1.held === 800, "S1: удержание муки = 800 г (400×2)", `got ${flourHolds1.held}`);
    const eggsHolds1 = await activeHolds(eggs, { order_id: order1 });
    expect(eggsHolds1.held === 4, "S1: удержание яиц = 4 шт (2×2)", `got ${eggsHolds1.held}`);

    const r2 = await one("SELECT public.reserve_order_inventory($1::uuid, $2::uuid) AS r", [order1, uOwner]);
    expect(r2.r.idempotent === true, "S1: повтор запроса — идемпотентный replay", JSON.stringify(r2.r));
    const flourHolds2 = await activeHolds(flour, { order_id: order1 });
    expect(flourHolds2.held === 800 && flourHolds2.rows === 1, "S1: дубль удержания не создан", JSON.stringify(flourHolds2));

    // Недостаток: доступно 10000 − 800 = 9200; запрос 9500 → полный отказ
    const order2 = await createOrder({ flourQty: 4750 });
    const neg = await expectRaise(() =>
      one("SELECT public.reserve_order_inventory($1::uuid, $2::uuid) AS r", [order2, uOwner])
    );
    expect(neg.raised && neg.message.includes("[order_reserve] insufficient:"), "S1: недостаток сырья → RAISE insufficient", neg.raised ? neg.message : "RAISE не получен");
    const order2Holds = await activeHolds(flour, { order_id: order2 });
    expect(order2Holds.rows === 0, "S1: полный отказ — БЕЗ частичного резерва", JSON.stringify(order2Holds));

    // Чужой склад не зависит от удержаний владельца
    const rivalOrder = crypto.randomUUID();
    await client.query(
      `INSERT INTO public.orders (id, number, user_id, confectioner_id, subtotal, total, status, payment_status, payment_method, metadata)
       VALUES ($1, $2, $3, $4, 100, 100, 'CONFIRMED', 'succeeded', 'cash', $5::jsonb)`,
      [
        rivalOrder,
        `PROBE-${rivalOrder.slice(0, 8)}`,
        uRival,
        uRival,
        JSON.stringify({
          acceptance_snapshot: {
            schema_version: 1,
            snapshot_id: `probe-${rivalOrder.slice(0, 8)}`,
            created_at: new Date().toISOString(),
            source: "probe",
            items: [{ product_id: product, quantity: 1, ingredients: [{ name: "Мука", qty: 3, unit: "шт", inventory_item_id: rivalItem }] }],
          },
        }),
      ]
    );
    await client.query(
      `INSERT INTO public.order_items (order_id, product_id, product_title, unit_price, quantity, total)
       VALUES ($1, $2, 'Торт rival', 100, 1, 100)`,
      [rivalOrder, product]
    );
    const rr = await one("SELECT public.reserve_order_inventory($1::uuid, $2::uuid) AS r", [rivalOrder, uRival]);
    expect(rr.r.reserved === true, "S1: параллельный заказ другого владельца резервирует свой склад", JSON.stringify(rr.r));
  } finally {
    await client.query("ROLLBACK TO SAVEPOINT s1");
  }

  // ==================== S2: партия гасит резерв заказа ====================
  console.log("\nS2. Партия с заказом → in_progress: погашение резерва заказа (нет двойного удержания)");
  await client.query("SAVEPOINT s2");
  try {
    const order1 = await createOrder({ flourQty: 400, eggsQty: 2 });
    await one("SELECT public.reserve_order_inventory($1::uuid, $2::uuid) AS r", [order1, uOwner]);
    const batch1 = await createBatch({ orderId: order1, plannedQty: 2 });

    const t = await one("SELECT public.transition_batch_status($1::uuid, $2::uuid, 'in_progress') AS r", [batch1, uOwner]);
    expect(
      t.r.reservation && t.r.reservation.reserved === true,
      "S2: переход in_progress создал резерв партии",
      JSON.stringify(t.r.reservation)
    );
    expect(
      (t.r.reservation?.extinguished_order_reservations ?? 0) === 2,
      "S2: резерв заказа ПОГАШЕН партией (2 строки released)",
      JSON.stringify(t.r.reservation)
    );
    const batchHolds = await activeHolds(flour, { batch_id: batch1 });
    expect(batchHolds.held === 600, "S2: удержание партии = 600 г (300×2)", `got ${batchHolds.held}`);
    const orderHolds = await activeHolds(flour, { order_id: order1 });
    expect(orderHolds.held === 0 && orderHolds.rows === 0, "S2: удержание заказа = 0 (замещено)", JSON.stringify(orderHolds));
    const totalFlour = await activeHolds(flour, null);
    expect(
      totalFlour.held === 600,
      "S2: СУММАРНОЕ удержание муки = 600, а не 800+600 (нет двойного резервирования)",
      `got ${totalFlour.held}`
    );
    const eggsHolds = await activeHolds(eggs, null);
    expect(eggsHolds.held === 0, "S2: яйца заказа освобождены (в нормах партии их нет)", `got ${eggsHolds.held}`);
    // Опциональная норма (сахар 120 > 100) пропущена, обязательная (мука) зарезервирована
    const sugarHolds = await activeHolds(sugar, { batch_id: batch1 });
    expect(sugarHolds.rows === 0, "S2: опциональная норма без остатка не резервируется и не отказывает переход", JSON.stringify(sugarHolds));

    const st = await one("SELECT status::text AS s FROM public.recipe_production_batches WHERE id = $1", [batch1]);
    expect(st.s === "in_progress", "S2: статус партии = in_progress", `got ${st.s}`);
  } finally {
    await client.query("ROLLBACK TO SAVEPOINT s2");
  }

  // ==================== S3: недостаток = полный отказ перехода партии ====================
  console.log("\nS3. Недостаток сырья: полный отказ перехода партии, статус остаётся planned");
  await client.query("SAVEPOINT s3");
  try {
    const order1 = await createOrder({ flourQty: 400, eggsQty: 2 });
    await one("SELECT public.reserve_order_inventory($1::uuid, $2::uuid) AS r", [order1, uOwner]);
    const batch1 = await createBatch({ orderId: order1, plannedQty: 2 });
    await one("SELECT public.transition_batch_status($1::uuid, $2::uuid, 'in_progress') AS r", [batch1, uOwner]);

    const batch2 = await createBatch({ orderId: null, plannedQty: 32 }); // 300×32 = 9600 > 9400 доступно
    const neg = await expectRaise(() =>
      one("SELECT public.transition_batch_status($1::uuid, $2::uuid, 'in_progress') AS r", [batch2, uOwner])
    );
    expect(
      neg.raised && neg.message.includes("[batch_reserve] insufficient:"),
      "S3: недостаток обязательной нормы → RAISE insufficient",
      neg.raised ? neg.message : "RAISE не получен"
    );
    const st = await one("SELECT status::text AS s FROM public.recipe_production_batches WHERE id = $1", [batch2]);
    expect(st.s === "planned", "S3: статус партии НЕ изменился (полный отказ перехода)", `got ${st.s}`);
    const holds = await activeHolds(flour, { batch_id: batch2 });
    expect(holds.rows === 0, "S3: резерв партии НЕ создан (без частичного резерва)", JSON.stringify(holds));
  } finally {
    await client.query("ROLLBACK TO SAVEPOINT s3");
  }

  // ==================== S4: списание партии ====================
  console.log("\nS4. Списание партии: погашение резерва + уменьшение остатка; запрет двойного расхода; гейты completed");
  await client.query("SAVEPOINT s4");
  try {
    const order1 = await createOrder({ flourQty: 400, eggsQty: 2 });
    await one("SELECT public.reserve_order_inventory($1::uuid, $2::uuid) AS r", [order1, uOwner]);
    const batch1 = await createBatch({ orderId: order1, plannedQty: 2 });
    await one("SELECT public.transition_batch_status($1::uuid, $2::uuid, 'in_progress') AS r", [batch1, uOwner]);

    const items = [{ item_id: flour, quantity: 600, unit: "г" }];
    const signature = sig(items.map(({ item_id, quantity }) => ({ item_id, quantity })));
    const w = await one(
      "SELECT public.apply_inventory_write_off_batch($1::uuid, $2::jsonb, $3::uuid, $4::uuid, $5::text, $6::text) AS r",
      [uOwner, JSON.stringify(items), order1, batch1, `pb:${batch1}`, signature]
    );
    expect(w.r.idempotent === false && (w.r.result?.applied?.length ?? 0) === 1, "S4: списание партии применено", JSON.stringify(w.r));
    const stock = await one("SELECT quantity::text AS q FROM public.inventory_items WHERE id = $1", [flour]);
    expect(Number(stock.q) === 9400, "S4: остаток муки уменьшен (10000 − 600)", `got ${stock.q}`);
    const holds = await activeHolds(flour, { batch_id: batch1 });
    expect(holds.rows === 0, "S4: резерв партии ПОГАШЕН списанием целиком", JSON.stringify(holds));

    // Повторное списание (та же сигнатура) → идемпотентный replay, расход НЕ повторяется
    const w2 = await one(
      "SELECT public.apply_inventory_write_off_batch($1::uuid, $2::jsonb, $3::uuid, $4::uuid, $5::text, $6::text) AS r",
      [uOwner, JSON.stringify(items), order1, batch1, `pb:${batch1}`, signature]
    );
    const stock2 = await one("SELECT quantity::text AS q FROM public.inventory_items WHERE id = $1", [flour]);
    expect(
      w2.r.idempotent === true && Number(stock2.q) === 9400,
      "S4: повторное списание запрещено (идемпотентный replay, остаток не изменился)",
      `idempotent=${w2.r.idempotent}, stock=${stock2.q}`
    );

    const c1 = await one("SELECT public.transition_batch_status($1::uuid, $2::uuid, 'completed') AS r", [batch1, uOwner]);
    expect(c1.r.idempotent === false && c1.r.batch.status === "completed", "S4: completed после списания разрешён", JSON.stringify(c1.r));

    // completed БЕЗ списания → отказ
    const batch3 = await createBatch({ orderId: null, plannedQty: 1 });
    await one("SELECT public.transition_batch_status($1::uuid, $2::uuid, 'in_progress') AS r", [batch3, uOwner]);
    const neg3 = await expectRaise(() =>
      one("SELECT public.transition_batch_status($1::uuid, $2::uuid, 'completed') AS r", [batch3, uOwner])
    );
    expect(
      neg3.raised && neg3.message.includes("[batch_transition] no_write_off:"),
      "S4: completed без списания запрещён (гейт в транзакции перехода)",
      neg3.raised ? neg3.message : "RAISE не получен"
    );

    // Аномалия: списание есть, активный резерв остался → completed запрещён
    const batch4 = await createBatch({ orderId: null, plannedQty: 0.1 });
    await one("SELECT public.transition_batch_status($1::uuid, $2::uuid, 'in_progress') AS r", [batch4, uOwner]);
    await client.query(
      `INSERT INTO public.inventory_write_offs (owner_id, batch_id, signature, items, result)
       VALUES ($1, $2, 'probe-anomaly-signature', '[]'::jsonb, '{}'::jsonb)`,
      [uOwner, batch4]
    );
    await client.query("UPDATE public.inventory_items SET quantity = quantity - 30 WHERE id = $1", [flour]);
    const neg4 = await expectRaise(() =>
      one("SELECT public.transition_batch_status($1::uuid, $2::uuid, 'completed') AS r", [batch4, uOwner])
    );
    expect(
      neg4.raised && neg4.message.includes("[batch_transition] open_reservation:"),
      "S4: completed с активным резервным обязательством запрещён",
      neg4.raised ? neg4.message : "RAISE не получен"
    );
  } finally {
    await client.query("ROLLBACK TO SAVEPOINT s4");
  }

  // ==================== S5: отмена партии / заказа ====================
  console.log("\nS5. Отмена партии без списания восстанавливает резерв заказа; отмена заказа освобождает");
  await client.query("SAVEPOINT s5");
  try {
    const order3 = await createOrder({ flourQty: 500, eggsQty: 1 });
    await one("SELECT public.reserve_order_inventory($1::uuid, $2::uuid) AS r", [order3, uOwner]);
    const batch5 = await createBatch({ orderId: order3, plannedQty: 1 });
    await one("SELECT public.transition_batch_status($1::uuid, $2::uuid, 'in_progress') AS r", [batch5, uOwner]);
    const afterStart = await activeHolds(flour, null);
    expect(afterStart.held === 300, "S5: после in_progress удержание = 300 г (партия)", `got ${afterStart.held}`);

    const cx = await one("SELECT public.transition_batch_status($1::uuid, $2::uuid, 'cancelled') AS r", [batch5, uOwner]);
    expect((cx.r.restored_order_reservations ?? 0) === 2, "S5: резерв заказа ВОССТАНОВЛЕН при отмене партии (мука + яйца)", JSON.stringify(cx.r));
    const orderHolds = await activeHolds(flour, { order_id: order3 });
    expect(orderHolds.held === 1000 && orderHolds.rows === 1, "S5: заказ снова держит 1000 г муки (500×2)", JSON.stringify(orderHolds));
    const batchHolds = await activeHolds(flour, { batch_id: batch5 });
    expect(batchHolds.rows === 0, "S5: резерв партии освобождён", JSON.stringify(batchHolds));

    const g = await one("SELECT public.apply_order_inventory_guard($1::uuid, 'CANCELLED', $2::uuid) AS r", [order3, uOwner]);
    expect((g.r.released ?? 0) === 2, "S5: отмена заказа освободила неиспользованное количество (обе строки)", JSON.stringify(g.r));
    const finalHolds = await activeHolds(flour, { order_id: order3 });
    expect(finalHolds.rows === 0, "S5: активных удержаний заказа нет", JSON.stringify(finalHolds));
  } finally {
    await client.query("ROLLBACK TO SAVEPOINT s5");
  }

  // ==================== S6: гейт READY ====================
  console.log("\nS6. READY: незакрытая производственная партия заказа блокирует переход");
  await client.query("SAVEPOINT s6");
  try {
    const order3 = await createOrder({ flourQty: 500, eggsQty: 1 });
    const batch6 = await createBatch({ orderId: order3, plannedQty: 1 });
    await one("SELECT public.transition_batch_status($1::uuid, $2::uuid, 'in_progress') AS r", [batch6, uOwner]);

    const neg6 = await expectRaise(() =>
      one("SELECT public.apply_order_inventory_guard($1::uuid, 'READY', $2::uuid) AS r", [order3, uOwner])
    );
    expect(
      neg6.raised && neg6.message.includes("open_production_batch:"),
      "S6: READY при партии заказа в in_progress запрещён",
      neg6.raised ? neg6.message : "RAISE не получен"
    );

    await one("SELECT public.transition_batch_status($1::uuid, $2::uuid, 'cancelled') AS r", [batch6, uOwner]);
    const g = await one("SELECT public.apply_order_inventory_guard($1::uuid, 'READY', $2::uuid) AS r", [order3, uOwner]);
    expect(g.r.action === "release_remaining", "S6: READY после закрытия партии разрешён (остаток резерва освобождён)", JSON.stringify(g.r));
  } finally {
    await client.query("ROLLBACK TO SAVEPOINT s6");
  }

  // ==================== S7: order-списание гасит резерв кумулятивно ====================
  console.log("\nS7. Order-списание (0081) погашает резерв кумулятивно; повтор сигнатуры = replay");
  await client.query("SAVEPOINT s7");
  try {
    const order4 = await createOrder({ flourQty: 400, eggsQty: 2 }); // норма 800 г
    await one("SELECT public.reserve_order_inventory($1::uuid, $2::uuid) AS r", [order4, uOwner]);

    const items1 = [{ item_id: flour, quantity: 300 }];
    const w1 = await one(
      "SELECT public.apply_order_write_off_atomic($1::uuid, $2::uuid, $3::jsonb, $4::text, $5::text, false, false) AS r",
      [uOwner, order4, JSON.stringify(items1), sig(items1), "probe write-off 1"]
    );
    expect((w1.r.applied?.length ?? 0) === 1, "S7: первое кумулятивное списание применено", JSON.stringify(w1.r));
    const hold1 = await activeHolds(flour, { order_id: order4 });
    expect(hold1.held === 500 && hold1.rows === 1, "S7: резерв погашен частично (800 − 300 = 500, ещё активен)", JSON.stringify(hold1));
    const stock1 = await one("SELECT quantity::text AS q FROM public.inventory_items WHERE id = $1", [flour]);
    expect(Number(stock1.q) === 9700, "S7: остаток склада уменьшен на 300", `got ${stock1.q}`);

    const items2 = [{ item_id: flour, quantity: 500 }];
    const sig2 = sig(items2);
    const w2 = await one(
      "SELECT public.apply_order_write_off_atomic($1::uuid, $2::uuid, $3::jsonb, $4::text, $5::text, false, false) AS r",
      [uOwner, order4, JSON.stringify(items2), sig2, "probe write-off 2"]
    );
    const hold2 = await activeHolds(flour, { order_id: order4 });
    expect(hold2.rows === 0, "S7: резерв ПОЛНОСТЬЮ погашен (ноль → consumed)", JSON.stringify(hold2));
    const stock2 = await one("SELECT quantity::text AS q FROM public.inventory_items WHERE id = $1", [flour]);
    expect(Number(stock2.q) === 9200, "S7: суммарное списание 800 г", `got ${stock2.q}`);

    const w3 = await one(
      "SELECT public.apply_order_write_off_atomic($1::uuid, $2::uuid, $3::jsonb, $4::text, $5::text, false, false) AS r",
      [uOwner, order4, JSON.stringify(items2), sig2, "probe write-off 2"]
    );
    const stock3 = await one("SELECT quantity::text AS q FROM public.inventory_items WHERE id = $1", [flour]);
    expect(
      w3.r.idempotent === true && Number(stock3.q) === 9200,
      "S7: повтор той же сигнатуры — идемпотентный replay, двойной расход запрещён",
      `idempotent=${w3.r.idempotent}, stock=${stock3.q}`
    );

    // READY при погашенном резерве муки и без партий — разрешён; остаток нормы,
    // не закрытый списанием (яйца: 2шт не списывались), освобождается
    const g = await one("SELECT public.apply_order_inventory_guard($1::uuid, 'READY', $2::uuid) AS r", [order4, uOwner]);
    expect(g.r.action === "release_remaining" && g.r.released === 1, "S7: гейт READY проходит; неиспользованный остаток нормы освобождён", JSON.stringify(g.r));
  } finally {
    await client.query("ROLLBACK TO SAVEPOINT s7");
  }

  // ============================ ИТОГ ============================
  await client.query("ROLLBACK");
  console.log("\n──────────────────────────────────────────────");
  console.log(`ROLLBACK выполнен — данные probe НЕ сохранены`);
  console.log(`Итог: PASS=${pass} FAIL=${fail}`);
  if (failures.length > 0) {
    console.log("Провалы:");
    for (const f of failures) console.log(`  - ${f.label}${f.detail ? ` :: ${f.detail}` : ""}`);
    process.exitCode = 1;
  } else {
    console.log("Все инварианты Z-INV/0104 подтверждены на уровне PostgreSQL.");
  }
} catch (e) {
  try {
    await client.query("ROLLBACK");
  } catch {}
  console.error("PROBE FATAL:", e.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
