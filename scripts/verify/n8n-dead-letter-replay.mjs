#!/usr/bin/env node
/**
 * scripts/verify/n8n-dead-letter-replay.mjs
 *
 * Replay недоставленных n8n-событий из dead-letter (audit_log, action='n8n.dead-letter').
 *
 * Gate 22 F5: скрипт утрачен вместе с коммитами Gate 20.2 (потеря worktree) —
 * восстановлен по контракту эмиттера src/lib/n8n.ts:
 *   • недоставка (не-2xx / сеть / таймаут 3s) → audit_log.metadata =
 *     { type, payload, error, eventId, deadLetteredAt };
 *   • доставка: POST {base}/conditera-{type}, заголовки X-Event-Id (+X-N8N-Secret
 *     если задан N8N_WEBHOOK_SECRET), тело {eventId,type,payload,occurredAt,source}.
 *
 * Режимы:
 *   --dry-run            (по умолчанию) показать, ЧТО будет отправлено, ничего не слать
 *   --send               реально переотправить недоставленные события
 *   --id <uuid>          replay только конкретной строки audit_log
 *   --max <n>            ограничить количество (по умолчанию 50, старые сначала)
 *   --mark               после успешной отправки пометить строку replayedAt
 *                        (в metadata) — защита от повторного replay
 *
 * Секреты не выводятся. Запуск из корня проекта (нужен .env.local или export env).
 *
 * Примеры:
 *   node scripts/verify/n8n-dead-letter-replay.mjs --dry-run
 *   node scripts/verify/n8n-dead-letter-replay.mjs --send --mark --max 20
 */

import { readFileSync } from "node:fs";

// ── env (.env.local как fallback) ───────────────────────────────────────────
function loadEnv() {
  const fromFile = {};
  try {
    for (const line of readFileSync(new URL("../../.env.local", import.meta.url), "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) fromFile[m[1]] = m[2];
    }
  } catch {
    /* .env.local не обязателен */
  }
  // .env.local проекта авторитетен для локального ops-скрипта: переменные
  // оболочки могут быть устаревшими/чужими (например DATABASE_URL платформы).
  return { ...process.env, ...fromFile };
}
const env = loadEnv();

// ── args ────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const has = (name) => args.includes(name);
const valueOf = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const DRY_RUN = !has("--send");
const MARK = has("--mark");
const ID = valueOf("--id");
const MAX = Math.max(1, Number(valueOf("--max") ?? 50) || 50);

const BASE = (env.N8N_WEBHOOK_BASE_URL || env.N8N_BASE_URL || "").trim();
const SECRET = (env.N8N_WEBHOOK_SECRET || "").trim();
const DATABASE_URL = env.DATABASE_URL;

if (!DATABASE_URL) {
  console.error("DATABASE_URL не задан (.env.local) — выход");
  process.exit(2);
}
if (DRY_RUN && !BASE) {
  console.log("N8N_WEBHOOK_BASE_URL не задан: dry-run покажет строки dead-letter, отправка невозможна.");
}

// ── pg ──────────────────────────────────────────────────────────────────────
const { default: pg } = await import("pg");
const client = new pg.Client({ connectionString: DATABASE_URL });
await client.connect();

const params = [];
let where = "action = 'n8n.dead-letter'";
// строки, уже переотправленные (--mark), не выбираем повторно
where += " AND NOT (metadata->>'replayedAt' IS NOT NULL)";
if (ID) {
  params.push(ID);
  where += ` AND id::text = $${params.length}`;
}
const { rows } = await client.query(
  `SELECT id, entity_id AS type, metadata, created_at
     FROM audit_log
    WHERE ${where}
    ORDER BY created_at ASC
    LIMIT ${MAX}`,
  params
);

if (rows.length === 0) {
  console.log("Dead-letter пуст (или всё уже replayed) — отправлять нечего.");
  await client.end();
  process.exit(0);
}

console.log(
  `${DRY_RUN ? "DRY-RUN" : "SEND"}: ${rows.length} недоставленных событий (старые сначала):`
);

let sent = 0;
let failed = 0;
for (const row of rows) {
  const meta = row.metadata ?? {};
  const type = meta.type || row.type;
  const payload = meta.payload ?? {};
  const eventId = meta.eventId || null;
  const originalError = meta.error || "";
  const endpoint = `${BASE.replace(/\/+$/, "")}/conditera-${type}`;

  console.log(
    `  [${row.created_at?.toISOString?.() ?? row.created_at}] type=${type} eventId=${eventId ?? "—"} причина="${String(originalError).slice(0, 80)}"`
  );

  if (DRY_RUN) continue;
  if (!BASE) {
    console.error("    N8N_WEBHOOK_BASE_URL не задан — отправка невозможна");
    failed += 1;
    continue;
  }

  const headers = { "Content-Type": "application/json" };
  // Replay сохраняет исходный eventId — приёмник с дедупликацией (G10.10)
  // распознает повторную доставку того же события; если приёмник уже успел
  // обработать — получим 200 {deduplicated:true}, двойной обработки не будет.
  if (eventId) headers["X-Event-Id"] = eventId;
  if (SECRET) headers["X-N8N-Secret"] = SECRET;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        eventId: eventId ?? `replay-${row.id}`,
        type,
        payload,
        occurredAt: meta.deadLetteredAt ?? row.created_at?.toISOString?.() ?? new Date().toISOString(),
        source: "conditera-replay",
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.ok) {
      sent += 1;
      const dedupNote = (await res.json().catch(() => ({})))?.deduplicated ? " (deduplicated)" : "";
      console.log(`    → 200 OK${dedupNote}`);
      if (MARK) {
        try {
          await client.query(
            `UPDATE audit_log SET metadata = metadata || jsonb_build_object('replayedAt', NOW(), 'replayStatus', $2::text) WHERE id = $1`,
            [row.id, "ok"]
          );
        } catch (markErr) {
          console.warn(`    ⚠ mark не удался (доставка успешна): ${String(markErr?.message ?? markErr).slice(0, 80)}`);
        }
      }
    } else {
      failed += 1;
      console.error(`    → HTTP ${res.status} ${res.statusText} — событие остаётся в dead-letter`);
      if (MARK) {
        try {
          await client.query(
            `UPDATE audit_log SET metadata = metadata || jsonb_build_object('replayedAt', NOW(), 'replayStatus', $2::text) WHERE id = $1`,
            [row.id, `http_${res.status}`]
          );
        } catch {
          /* mark не влияет на результат доставки */
        }
      }
    }
  } catch (err) {
    failed += 1;
    console.error(`    → сеть/таймаут: ${String(err?.message ?? err).slice(0, 100)}`);
  }
}

console.log(DRY_RUN ? "dry-run завершён (ничего не отправлено)" : `Отправлено: ${sent}, не доставлено: ${failed}`);
await client.end();
process.exit(DRY_RUN ? 0 : failed > 0 ? 1 : 0);
