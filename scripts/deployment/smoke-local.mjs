#!/usr/bin/env node
/**
 * scripts/deployment/smoke-local.mjs — smoke-тест локального развёртывания.
 *
 * Проверяет минимальный жизнеспособный контур БЕЗ изменения данных:
 *   1. /api/health, /, /catalog, /tenders — HTTP 200
 *   2. /api/csrf-token — выдаёт токен
 *   3. Демо-вход (customer@demo.ru) → JWT
 *   4. GET /api/confectioner/transactions — журнал баланса (0064) + сверка
 *   5. Chat :3030 /health, n8n-receiver :5678 /healthz (если запущены)
 *
 * Использование: node scripts/deployment/smoke-local.mjs [--base http://127.0.0.1:3000]
 * Exit 0 = все проверки зелёные. Значения секретов не выводятся.
 */

const args = process.argv.slice(2);
const valOf = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const BASE = valOf("--base") ?? process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:3000";
const CHAT = valOf("--chat") ?? "http://127.0.0.1:3030";
const RECEIVER = valOf("--receiver") ?? "http://127.0.0.1:5678";

let failures = 0;
const check = async (name, fn) => {
  try {
    const detail = await fn();
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ""}`);
  } catch (e) {
    failures += 1;
    console.log(`  ✗ ${name} — ${e.message}`);
  }
};
const expectStatus = async (url, status, init) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(30000), ...init });
  if (res.status !== status) throw new Error(`HTTP ${res.status} (ожидался ${status})`);
  return res;
};

console.log(`Smoke: ${BASE}`);

await check("GET /api/health → 200", async () => {
  const res = await expectStatus(`${BASE}/api/health`, 200);
  const j = await res.json();
  return `status=${j.status ?? "?"}`;
});
await check("GET / → 200", () => expectStatus(`${BASE}/`, 200).then(() => ""));
await check("GET /catalog → 200", () => expectStatus(`${BASE}/catalog`, 200).then(() => ""));
await check("GET /tenders → 200", () => expectStatus(`${BASE}/tenders`, 200).then(() => ""));
await check("GET /api/csrf-token → 200 + token", async () => {
  const res = await expectStatus(`${BASE}/api/csrf-token`, 200);
  const j = await res.json();
  if (!j.token) throw new Error("токен пуст");
  return `header=${j.header ?? "x-csrf-token"}`;
});
await check("POST /api/auth/login (demo) → 200 + JWT", async () => {
  const res = await expectStatus(`${BASE}/api/auth/login`, 200, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "customer@demo.ru", password: "Demo123!" }),
  });
  const j = await res.json();
  if (!j.accessToken && !j.token) throw new Error("JWT не выдан");
  return "JWT выдан";
});
await check("GET /api/confectioner/transactions (кондитер) → 200 + сверка", async () => {
  const login = await expectStatus(`${BASE}/api/auth/login`, 200, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "confectioner@demo.ru", password: "Demo123!" }),
  }).then((r) => r.json());
  const token = login.accessToken ?? login.token;
  const res = await expectStatus(`${BASE}/api/confectioner/transactions?limit=5`, 200, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const j = await res.json();
  if (typeof j.ledgerConsistent !== "boolean") throw new Error("нет ledgerConsistent");
  if (!j.ledgerConsistent) throw new Error(`ДРЕЙФ: balance=${j.balance} ledger=${j.ledgerSum}`);
  return `balance=${j.balance}, tx=${j.transactions?.length ?? 0}, журнал сходится`;
});
if (await reachable(CHAT + "/health")) {
  await check("Chat :3030 /health → ok", async () => {
    const res = await expectStatus(`${CHAT}/health`, 200);
    const j = await res.json();
    if (j.status !== "ok") throw new Error(`status=${j.status}`);
    return `uptime=${Math.round(j.uptime ?? 0)}s`;
  });
} else {
  console.log(`  ⊘ chat ${CHAT} не запущен (опционально для smoke)`);
}
if (await reachable(RECEIVER + "/healthz")) {
  await check("n8n-receiver :5678 /healthz → ok", () =>
    expectStatus(`${RECEIVER}/healthz`, 200).then(() => ""));
} else {
  console.log(`  ⊘ n8n-receiver ${RECEIVER} не запущен (опционально; магазин работает без него)`);
}

console.log(failures === 0 ? "SMOKE PASS" : `SMOKE FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);

async function reachable(url) {
  try {
    await fetch(url, { signal: AbortSignal.timeout(3000) });
    return true;
  } catch {
    return false;
  }
}
