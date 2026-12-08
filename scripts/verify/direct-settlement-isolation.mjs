#!/usr/bin/env node
/**
 * scripts/verify/direct-settlement-isolation.mjs
 *
 * Этап 1 (прямой расчёт): СТАТИЧЕСКОЕ ДОКАЗАТЕЛЬСТВО изоляции нового
 * жизненного цикла заказа от финансовых машин платформы.
 *
 * Проверяемые инварианты (модель владельца, 2026-12-08):
 *   I1. Чекаут физически не создаёт provider-платежи: в POST /api/checkout нет
 *       createPayment / @/lib/yookassa / записи в payments / financial_ledger.
 *   I2. Все новые заказы создаются payment_method='direct' (оба пути создания).
 *   I3. Прямой расчёт фиксируется в direct_payments с реквизитами-снимком.
 *   I4. Роут direct-payment не вызывает финансовых функций платформы
 *       (financial_ledger, баланс, эскроу, RPC возвратов).
 *   I5. Производство (PENDING→CONFIRMED) для direct-заказов закрыто до
 *       подтверждения кондитером (гейты в PATCH и accept).
 *   I6. API методов оплаты объявляет yookassa:false на уровне приложения.
 *   I7. Guard-триггер 0103 существует и запрещает escrow/released для direct.
 *   I8. payment/create блокирует прямой заказ (легаси-контур не достаёт новые).
 *
 * Запуск: node scripts/verify/direct-settlement-isolation.mjs
 * Выход:  0 — все инварианты выполнены; 1 — нарушение (списком).
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const rel = (p) => resolve(root, p);
const read = (p) => readFileSync(rel(p), "utf8");

const failures = [];
const passed = [];

function check(id, condition, message) {
  if (condition) {
    passed.push(`${id}: ${message}`);
  } else {
    failures.push(`${id}: НАРУШЕНО — ${message}`);
  }
}

function mustNotContain(id, file, symbols) {
  let src;
  try {
    src = read(file);
  } catch {
    failures.push(`${id}: файл не найден — ${file}`);
    return;
  }
  for (const s of symbols) {
    check(`${id}`, !src.includes(s), `${file} не содержит «${s}»`);
  }
}

function mustContain(id, file, symbols) {
  let src;
  try {
    src = read(file);
  } catch {
    failures.push(`${id}: файл не найден — ${file}`);
    return;
  }
  for (const s of symbols) {
    check(`${id}`, src.includes(s), `${file} содержит «${s}»`);
  }
}

// --- I1/I2/I3: чекаут ---
mustNotContain("I1", "src/app/api/checkout/route.ts", [
  "createPayment(",
  "from \"@/lib/yookassa\"",
  "recordFinancialEntrySafe",
]);
{
  // payments в checkout допустим ТОЛЬКО как read в replay-ветке (возврат
  // сохранённого confirmation_url legacy-платежа) — insert/письмо запрещены.
  const src = read("src/app/api/checkout/route.ts");
  const paymentsRefs = src.split('from("payments")').length - 1;
  check("I1", paymentsRefs <= 1, `checkout обращается к payments не более 1 раза (read replay), сейчас: ${paymentsRefs}`);
  const idx = src.indexOf('from("payments")');
  if (idx >= 0) {
    const after = src.slice(idx, idx + 400);
    check("I1", !/\.insert\(/.test(after), "checkout не вставляет строки в payments (только read в replay)");
  }
}
mustContain("I2/I3", "src/app/api/checkout/route.ts", [
  'payment_method: "direct"',
  'from("direct_payments")',
  "destination_snapshot",
  "buildPaymentPurpose",
  'paymentRoute: "direct"',
]);

// --- I2/I3: вторичный путь создания заказа ---
mustNotContain("I1/I2", "src/app/api/orders/route.ts", [
  "createPayment",
  "recordFinancialEntrySafe",
  'from("payments")',
]);
mustContain("I2/I3", "src/app/api/orders/route.ts", [
  'payment_method: "direct"',
  'from("direct_payments")',
  "destination_snapshot",
  "buildPaymentPurpose",
]);

// --- I4: direct-payment не касается финансов платформы ---
mustNotContain(
  "I4",
  "src/app/api/orders/[id]/direct-payment/route.ts",
  [
    "recordFinancialEntrySafe",
    "financial_ledger",
    "add_confectioner_balance",
    "deduct_confectioner_balance",
    "release_escrow_order",
    "apply_yookassa_refund",
    "reserve_refund",
    'from("payments")',
    'from("financial_ledger")',
    "yookassa",
  ]
);
mustContain("I4", "src/app/api/orders/[id]/direct-payment/route.ts", [
  '"mark_paid"',
  '"reject_claim"',
  '"payment_claimed"',
  'status: "confirmed"',
  ".in(\"status\", [\"awaiting_payment\", \"payment_claimed\"])",
  "не банковская сверка",
]);

// --- I5: гейты производства ---
mustContain("I5", "src/app/api/orders/[id]/accept/route.ts", [
  'order.payment_method === "direct"',
  'dp.status !== "confirmed"',
  "PAYMENT_NOT_CONFIRMED",
]);
mustContain("I5", "src/app/api/orders/[id]/route.ts", [
  'order.payment_method === "direct"',
  'dp.status !== "confirmed"',
]);

// --- I6: публичная политика методов оплаты ---
mustContain("I6", "src/app/api/payment-methods/route.ts", ["yookassa: false"]);

// --- I7: guard-триггер миграции 0103 ---
const migrationFile = "supabase/migrations/0103_direct_settlement.sql";
if (!existsSync(rel(migrationFile))) {
  failures.push("I7: файл не найден — " + migrationFile);
} else {
  mustContain("I7", migrationFile, [
    "orders_direct_money_guard",
    "trg_orders_direct_money_guard",
    "'escrow', 'released'",
    "DIRECT_ORDER_NO_PLATFORM_MONEY",
    "DIRECT_ORDER_NO_PAYOUT",
    "payment_claimed",
    "payout_reserved_at IS DISTINCT FROM",
  ]);
  const m = read(migrationFile);
  check(
    "I7",
    !/DROP FUNCTION\s+public\.(add_confectioner_balance|deduct_confectioner_balance|release_escrow_order|reserve_refund|apply_yookassa_refund)/.test(m),
    "0103 не отключает legacy-функции (аддитивность)"
  );
  check(
    "I7",
    !/DROP TABLE|DROP TYPE|DROP COLUMN/i.test(m),
    "0103 не удаляет таблицы/типы/колонки (аддитивность)"
  );
}

// --- I8: легаси-ретрай не достаёт прямые заказы ---
mustContain("I8", "src/app/api/payment/create/route.ts", [
  'order.payment_method === "direct"',
]);

// --- Итог ---
console.log("=== DIRECT SETTLEMENT ISOLATION (Этап 1) ===");
for (const p of passed) console.log(`  PASS  ${p}`);
if (failures.length > 0) {
  console.log("");
  for (const f of failures) console.error(`  FAIL  ${f}`);
  console.error(`\nИзоляция нарушена: ${failures.length} проверок не пройдено.`);
  process.exit(1);
} else {
  console.log(`\nВсе инварианты выполнены (${passed.length} проверок): новый жизненный`);
  console.log("цикл заказа не запускает старые финансовые триггеры, а guard-триггер");
  console.log("0103 запрещает старым функциям менять финансовые данные прямых заказов.");
}
