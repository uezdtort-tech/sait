/**
 * mini-services/n8n-receiver/index.ts
 *
 * Локальный приёмник n8n-webhook'ов (порт 5678) для dev-среды без Docker.
 *
 * Зачем: Conditera шлёт события (src/lib/n8n.ts emitEvent) на
 * `${N8N_WEBHOOK_BASE_URL || N8N_BASE_URL}/conditera-${type}`. Канонический
 * webhook-URL настоящего n8n — `http://host:5678/webhook/<path>` → в
 * production N8N_WEBHOOK_BASE_URL заканчивается на /webhook, и полный путь
 * события = `/webhook/conditera-${type}`. Этот приёмник принимает ОБЕ формы
 * (`/conditera-*` и `/webhook/conditera-*`) и логирует события, отвечая 200:
 *   1) проверить webhook-контракт end-to-end;
 *   2) health /api/health показывает n8n:"ok";
 *   3) поднять настоящий n8n (npx n8n) на этом же порту — код приложения
 *      менять не нужно (fail-safe: если n8n выключен, приложение работает).
 *
 * Запуск: bun run dev из этого каталога.
 */

import { timingSafeEqual } from "node:crypto";
import { checkAndRecord } from "./dedup";

const PORT = 5678;
const SECRET = process.env.N8N_WEBHOOK_SECRET || "";

/** Gate 22: тайминг-сейф сравнение секрета (паритет с G10.11 в основном приложении). */
function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

const received: { at: string; type: string; payload: unknown }[] = [];
// Дедупликация по eventId (Gate 20 G10.10): TTL 1h, лимит 10000 ключей —
// см. ./dedup.ts. Эмиттер (src/lib/n8n.ts) шлёт eventId в теле и X-Event-Id.
const seenEvents = new Map<string, number>();

Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);

    if (url.pathname === "/healthz") {
      return Response.json({ status: "ok", service: "n8n-receiver", received: received.length });
    }

    if (url.pathname === "/events") {
      return Response.json({ events: received.slice(-50) });
    }

    // Канон n8n: /webhook/conditera-<type>; также принимаем /conditera-<type>
    // (прямая форма, когда N8N_WEBHOOK_BASE_URL не задан)
    const eventPath = url.pathname.startsWith("/webhook/conditera-")
      ? url.pathname.slice("/webhook".length)
      : url.pathname;
    if (req.method === "POST" && eventPath.startsWith("/conditera-")) {
      const type = eventPath.replace("/conditera-", "");
      if (SECRET) {
        const header = req.headers.get("x-n8n-secret") ?? "";
        if (!header || !safeEqual(header, SECRET)) {
          return Response.json({ error: "bad secret" }, { status: 401 });
        }
      }
      let payload: unknown = null;
      try {
        payload = await req.json();
      } catch {
        payload = null;
      }

      // G10.10: повторная доставка того же eventId — дубликат → 200 {deduplicated:true}.
      const body = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
      const bodyEventId = typeof body.eventId === "string" ? body.eventId : "";
      const eventId = bodyEventId || req.headers.get("x-event-id") || "";
      const dedup = checkAndRecord(seenEvents, eventId || null);
      if (dedup.duplicate) {
        console.log(
          `[n8n-receiver] dedup: event=${type} eventId=${eventId} — повторная доставка (TTL 1h), пропущена`
        );
        return Response.json({ deduplicated: true, type, eventId });
      }

      received.push({ at: new Date().toISOString(), type, payload });
      if (received.length > 500) received.splice(0, received.length - 500);
      console.log(
        `[n8n-receiver] event=${type} total=${received.length}${eventId ? ` eventId=${eventId}` : ""}`
      );
      return Response.json({ received: true, type });
    }

    return Response.json({
      service: "conditera-n8n-receiver",
      note: "dev-заглушка n8n. Настоящий n8n: npx n8n (порт 5678), workflows — n8n-workflows/*.json",
      endpoints: ["POST /conditera-<type>", "POST /webhook/conditera-<type>", "GET /events", "GET /healthz"],
    });
  },
});

console.log(`[n8n-receiver] listening on http://localhost:${PORT}`);
