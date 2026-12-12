/**
 * telegram-poller — long-polling воркер Telegram-бота Conditera (порт 3032 health).
 *
 * Зачем (2026-12, указание владельца «телеграм-бот не работает»): webhook-режим
 * требует публичного HTTPS-URL, которого в песочнице/dev нет. Long polling не
 * требует ни URL, ни TLS — бот работает везде, где есть исходящий интернет.
 *
 * Как работает:
 *   1. Читает TELEGRAM_BOT_TOKEN (process.env → fallback ../../.env.local, как
 *      в cron-runner/chat-server). Пусто → понятная ошибка и exit(0) — честное
 *      поведение, не заглушка.
 *   2. getMe при старте — проверка токена + лог имени бота.
 *   3. Цикл: GET /bot<TOKEN>/getUpdates?offset=<n>&timeout=25 — Telegram держит
 *      соединение до 25 с, пустой интервал не грузит CPU.
 *   4. Каждый update → POST ${APP_URL}/api/telegram/webhook — ТОЧНО тот же
 *      контракт, что у Telegram в webhook-режиме: JSON-body update и, если
 *      задан TELEGRAM_WEBHOOK_SECRET, заголовок «X-Telegram-Bot-Api-Secret-Token»
 *      (src/app/api/telegram/webhook/route.ts сравнивает его timing-safe).
 *   5. Offset = last_update_id + 1, инкремент ТОЛЬКО после 2xx POST — при
 *      падении Next.js апдейты не теряются, Telegram вернёт их снова.
 *   6. Сетевые ошибки → экспоненциальный backoff 1s → 60s (cap), успех — сброс.
 *
 * Health: GET /health или /healthz → {status, tokenSet, lastUpdateId, updatesProcessed}
 * (порт TG_POLLER_HEALTH_PORT, дефолт 3032). Токен в health НЕ публикуется.
 *
 * Env:
 *   TELEGRAM_BOT_TOKEN       — токен из @BotFather (обязателен)
 *   TELEGRAM_WEBHOOK_SECRET  — секрет webhook-роута (опционален; если задан —
 *                              шлётся в заголовке, роут проверяет)
 *   APP_URL                  — куда слать updates (дефолт http://127.0.0.1:3000)
 *   TG_POLLER_HEALTH_PORT    — порт health (дефолт 3032)
 *
 * Запуск: cd mini-services/telegram-poller && bun run dev
 */

import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import path from "path";

const HERE = typeof import.meta.dir === "string"
  ? import.meta.dir
  : path.dirname(fileURLToPath(import.meta.url));

// ===== Env: process.env → ../../.env.local (паттерн cron-runner) =====

function readEnvLocalValue(name: string): string {
  try {
    const src = readFileSync(path.resolve(HERE, "../../.env.local"), "utf8");
    const v = src.match(new RegExp(`^${name}=(.*)$`, "m"))?.[1]?.trim().replace(/^["']+|["']+$/g, "") ?? "";
    return v && !v.startsWith("CHANGE_ME") ? v : "";
  } catch {
    return ""; // .env.local отсутствует — останемся на process.env
  }
}

function envOr(name: string, fallback = ""): string {
  return (process.env[name] || "").trim() || readEnvLocalValue(name) || fallback;
}

const BOT_TOKEN = envOr("TELEGRAM_BOT_TOKEN");
const WEBHOOK_SECRET = envOr("TELEGRAM_WEBHOOK_SECRET");
const APP_URL = envOr("APP_URL", envOr("NEXT_PUBLIC_APP_URL", "http://127.0.0.1:3000")).replace(/\/+$/, "");
const HEALTH_PORT = Number(envOr("TG_POLLER_HEALTH_PORT", "3032")) || 3032;
// Дефолт — реальный Telegram Bot API; TG_POLLER_API_BASE позволяет указать
// локальный мок (см. /tmp/mock-tg-api.ts) для проверки цикла без токена.
const API_BASE = envOr("TG_POLLER_API_BASE", "https://api.telegram.org").replace(/\/+$/, "");

// Long poll: Telegram ждёт до timeout секунд; fetch-таймаут даём с запасом на
// латентность сети (AbortSignal.timeout).
const POLL_TIMEOUT_SEC = 25;
const FETCH_TIMEOUT_MS = (POLL_TIMEOUT_SEC + 10) * 1000;
const BACKOFF_START_MS = 1_000;
const BACKOFF_MAX_MS = 60_000;

// ===== Состояние (для health и логов) =====

const state = {
  status: "starting" as "running" | "degraded",
  lastUpdateId: 0,
  updatesProcessed: 0,
  lastPollAt: null as number | null,
  lastError: null as string | null,
  botUsername: null as string | null,
};

function log(...args: unknown[]): void {
  console.info("[tg-poller]", ...args);
}

// ===== Telegram API =====

interface TgApiResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
}

async function tgApi<T>(method: string, body?: Record<string, unknown>): Promise<TgApiResponse<T>> {
  const res = await fetch(`${API_BASE}/bot${BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    body: body ? JSON.stringify(body) : undefined,
  });
  return (await res.json()) as TgApiResponse<T>;
}

interface TgUpdate {
  update_id: number;
  message?: { chat?: { id?: number }; from?: { username?: string; first_name?: string }; text?: string };
  callback_query?: { data?: string };
}

// ===== Доставка update в webhook-роут Next.js =====

/**
 * POST ${APP_URL}/api/telegram/webhook — тот же контракт, что Telegram Bot API:
 * JSON update + заголовок X-Telegram-Bot-Api-Secret-Token (если секрет задан).
 * Возвращает true только при 2xx — иначе offset НЕ двигается (retry).
 */
async function deliverToUpdateWebhook(update: TgUpdate): Promise<boolean> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (WEBHOOK_SECRET) {
    // Роут читает request.headers.get("X-Telegram-Bot-Api-Secret-Token") и
    // сверяет через timingSafeEqualStr с TELEGRAM_WEBHOOK_SECRET.
    headers["X-Telegram-Bot-Api-Secret-Token"] = WEBHOOK_SECRET;
  }
  // Без секрета роут принимает update только в dev (предупреждение печатаем один
  // раз при старте); в production роут fail-closed (503) — там секрет обязателен.

  const res = await fetch(`${APP_URL}/api/telegram/webhook`, {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(30_000),
    body: JSON.stringify(update),
  });
  if (!res.ok) {
    const text = (await res.text().catch(() => "")).slice(0, 200);
    log(`webhook → HTTP ${res.status}: ${text}`);
    return false;
  }
  return true;
}

function describeUpdate(u: TgUpdate): string {
  const text = u.message?.text ? ` "${u.message.text.slice(0, 60)}"` : "";
  const chat = u.message?.chat?.id ?? u.callback_query?.message?.chat?.id ?? "?";
  const kind = u.message ? "message" : u.callback_query ? "callback_query" : "other";
  return `#${u.update_id} ${kind} chat=${chat}${text}`;
}

// ===== Main loop =====

let backoffMs = BACKOFF_START_MS;

async function pollLoop(): Promise<void> {
  log(`long-polling запущен: getUpdates(timeout=${POLL_TIMEOUT_SEC}) → POST ${APP_URL}/api/telegram/webhook`);
  state.status = "running";

  while (true) {
    try {
      const data = await tgApi<TgUpdate[]>("getUpdates", {
        offset: state.lastUpdateId + 1,
        timeout: POLL_TIMEOUT_SEC,
        // Те же типы, что и в setWebhook (src/lib/telegram-bot.ts)
        allowed_updates: ["message", "callback_query", "inline_query", "chat_member"],
      });

      if (!data.ok) {
        state.lastError = `getUpdates: ${data.description ?? "unknown"}`;
        log("getUpdates error:", data.error_code, data.description);
        await sleep(backoffMs);
        backoffMs = Math.min(backoffMs * 2, BACKOFF_MAX_MS);
        continue;
      }

      state.lastPollAt = Date.now();

      const updates = data.result ?? [];
      if (updates.length === 0) {
        // Обычный long-poll timeout: очередь пуста — можно сбросить backoff
        backoffMs = BACKOFF_START_MS;
        continue;
      }

      let allDelivered = true;
      for (const update of updates) {
        log("update:", describeUpdate(update));
        // Подтверждение только после успешного POST 2xx: при падении Next.js
        // offset останется на месте и Telegram вернёт апдейт повторно.
        const delivered = await deliverToUpdateWebhook(update);
        if (!delivered) {
          state.lastError = `webhook delivery failed for update ${update.update_id}`;
          log("webhook недоступен/отклонил update — retry с тем же offset после backoff");
          allDelivered = false;
          break; // выходим из батча, getUpdates вернёт этот апдейт снова
        }
        state.lastUpdateId = Math.max(state.lastUpdateId, update.update_id);
        state.updatesProcessed++;
        state.lastError = null;
      }
      // Backoff сбрасываем ТОЛЬКО когда батч доставлен целиком: пока есть
      // недоставленные апдейты, Telegram отвечает getUpdates мгновенно — без
      // этой защиты retry-цикл крутился бы с интервалом 1с (backoff не рос бы).
      if (allDelivered) backoffMs = BACKOFF_START_MS;
      else {
        await sleep(backoffMs);
        backoffMs = Math.min(backoffMs * 2, BACKOFF_MAX_MS);
      }
    } catch (err) {
      state.lastError = err instanceof Error ? err.message : String(err);
      log("сетевая ошибка polling:", state.lastError, "— backoff", backoffMs, "ms");
      await sleep(backoffMs);
      backoffMs = Math.min(backoffMs * 2, BACKOFF_MAX_MS);
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ===== Health endpoint =====

function healthJson(): Record<string, unknown> {
  return {
    status: state.status,
    service: "telegram-poller",
    tokenSet: Boolean(BOT_TOKEN),
    webhookSecretSet: Boolean(WEBHOOK_SECRET),
    appUrl: APP_URL,
    botUsername: state.botUsername,
    lastUpdateId: state.lastUpdateId,
    updatesProcessed: state.updatesProcessed,
    lastPollAt: state.lastPollAt ? new Date(state.lastPollAt).toISOString() : null,
    lastError: state.lastError,
    now: new Date().toISOString(),
  };
}

Bun.serve({
  port: HEALTH_PORT,
  fetch(req) {
    const url = (req.url || "/").split("?")[0];
    if (url.endsWith("/health") || url.endsWith("/healthz")) {
      return new Response(JSON.stringify(healthJson()), {
        headers: { "Content-Type": "application/json" },
      });
    }
    return Response.json({ error: "not-found", hint: "GET /health" }, { status: 404 });
  },
});

// ===== Bootstrap =====

async function main(): Promise<void> {
  log(`health: http://127.0.0.1:${HEALTH_PORT}/health · APP_URL=${APP_URL}`);

  if (!BOT_TOKEN) {
    console.error(
      "[tg-poller] TELEGRAM_BOT_TOKEN не задан — poller не запущен (задай токен в .env.local)"
    );
    process.exit(0);
  }

  log("tokenSet: true (значение скрыто)");
  if (!WEBHOOK_SECRET) {
    log("TELEGRAM_WEBHOOK_SECRET не задан — updates уходят в webhook без секрет-заголовка (работает только при NODE_ENV!=production роута)");
  } else {
    log("TELEGRAM_WEBHOOK_SECRET задан — шлю заголовок X-Telegram-Bot-Api-Secret-Token с каждым update");
  }

  // Проверка токена: getMe → имя бота в лог (без печати токена)
  try {
    const me = await tgApi<{ id: number; username?: string; first_name?: string }>("getMe");
    if (me.ok && me.result) {
      state.botUsername = me.result.username ?? null;
      log(`бот авторизован: @${me.result.username} (${me.result.first_name})`);
    } else {
      // 401 Unauthorized / невалидный токен — polling бессмыслен
      console.error(`[tg-poller] getMe failed: ${me.error_code} ${me.description}`);
      process.exit(1);
    }
  } catch (err) {
    // Сеть недоступна — не выходим: цикл pollLoop сам будет ретраить с backoff
    log("getMe недоступен (сеть?), продолжаем — pollLoop будет ретраить:", err instanceof Error ? err.message : err);
    state.status = "degraded";
  }

  await pollLoop();
}

// Graceful shutdown
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    log(`${sig} получен — остановка`);
    process.exit(0);
  });
}

await main();
