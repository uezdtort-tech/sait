/**
 * Gate 22 F4 — живая проверка идемпотентности redeem (миграция 0063).
 * Два ПАРАЛЛЕЛЬНЫХ вызова redeem_bonus_for_order на одного пользователя и заказ:
 * ровно один успех, один отказ 'already exists'; баланс списан ОДИН раз;
 * в журнале ровно одна REDEEM-строка. Сценарий идемпотентно очищается за собой.
 */
import { readFileSync } from "node:fs";
import pg from "pg";

const env = Object.fromEntries(
  readFileSync(new URL("../../.env.local", import.meta.url), "utf8")
    .split("\n").filter((l) => l.includes("=")).map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    })
);
const client = new pg.Client({ connectionString: env.DATABASE_URL });
await client.connect();

const results = [];
const q = async (text, params) => (await client.query(text, params)).rows;
const uid = (await q("SELECT id FROM profiles WHERE email='customer@demo.ru'"))[0].id;

// очистка прошлого прогона (идемпотентность скрипта)
await q("DELETE FROM loyalty_transactions WHERE user_id=$1 AND order_id IS NULL AND type='REDEEM' AND description LIKE '%race-verify%'", [uid]);
await q("UPDATE profiles SET bonus_balance = COALESCE(bonus_balance,0) WHERE id=$1", [uid]);

const orderId = (await q("SELECT uuid_generate_v4() AS id"))[0].id;
// FK на orders — создаём временный заказ (минимальные NOT NULL: number, user_id, total)
const ord = await q(
  `INSERT INTO orders (id, user_id, number, status, payment_status, total, created_at, updated_at)
   VALUES ($1, $2, 'UK-RACE-VERIFY', 'PENDING', 'pending', 1000, NOW(), NOW())
   RETURNING id`,
  [orderId, uid]
);
const realOrderId = ord[0].id;

const before = (await q("SELECT COALESCE(bonus_balance,0) AS b FROM profiles WHERE id=$1", [uid]))[0].b;
// сеём достаточный тестовый баланс (восстанавливаем исходный после гонки)
await q("UPDATE profiles SET bonus_balance = 500 WHERE id=$1", [uid]);

// Гонка: два параллельных redeem по 100 баллов
const [r1, r2] = await Promise.allSettled([
  client.query("SELECT redeem_bonus_for_order($1, $2, 100) AS nb", [uid, realOrderId]),
  client.query("SELECT redeem_bonus_for_order($1, $2, 100) AS nb", [uid, realOrderId]),
]);

const ok = r1.status === "fulfilled" ? r1 : r2;
const fail = r1.status === "rejected" ? r1 : r2;
const after = (await q("SELECT COALESCE(bonus_balance,0) AS b FROM profiles WHERE id=$1", [uid]))[0].b;
const rows = await q("SELECT id FROM loyalty_transactions WHERE user_id=$1 AND order_id=$2 AND type='REDEEM'", [uid, realOrderId]);

const failMsg = fail.status === "rejected" ? String(fail.reason?.message ?? fail.reason) : "(нет отказа)";
const pass = ok.status === "fulfilled" && fail.status === "rejected"
  && failMsg.includes("already exists")
  && 500 - Number(after) === 100
  && rows.length === 1;

console.log(`seeded=500 after=${after} delta=${500 - Number(after)}`);
console.log(`ok=${ok.status === "fulfilled"} newBalance=${ok.status === "fulfilled" ? ok.value.rows[0].nb : "-"} | fail=${fail.status === "rejected"} msg="${failMsg.slice(0, 80)}" | journalRows=${rows.length}`);
console.log(pass ? "RACE-VERIFY PASS: двойное списание исключено (0063)" : "RACE-VERIFY FAIL");

// идемпотентная очистка
await q("DELETE FROM loyalty_transactions WHERE user_id=$1 AND order_id=$2", [uid, realOrderId]);
await q("UPDATE profiles SET bonus_balance=$2 WHERE id=$1", [uid, before]);
await q("DELETE FROM orders WHERE id=$1", [realOrderId]);
await client.end();
process.exit(pass ? 0 : 1);
