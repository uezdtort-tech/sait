/**
 * cron-runner — мини-сервис планировщика Conditera (порт 3031).
 *
 * Зачем (2026-12, план «Делай» п.2): auto-post (/api/channel/auto-post) был
 * готов, но ни к чему не был привязан — crontab в песочнице отсутствует,
 * docker недоступен, n8n — dev-заглушка. Этот сервис — исполняемый
 * cron-реестр: читает cron-registry.json и дёргает внутренние API-роуты
 * (Next :3000) по расписанию, подставляя X-Cron-Secret из .env.local.
 *
 * Расписания:
 *   • interval — каждые N минут от старта;
 *   • cron — 5-полей (мин час дд мм дн), поддержка * , - / (без @-макросов).
 *
 * Гарантии:
 *   • single-shot на минуту: dedup по ключу «task|YYYY-MM-DDTHH:mm» —
 *     повторный тик в ту же минуту не даёт двойного запуска;
 *   • overlap-защита: задача не запускается, пока предыдущий её запуск не
 *     завершился (не считая interval-дедлайн — следующий тик просто пропустится);
 *   • fetch с AbortSignal.timeout, лог каждой попытки в stdout;
 *   • секрет: CRON_SECRET из env, иначе парсится ../../.env.local (как в
 *     chat-server) — если и там пусто, запрос уходит без заголовка и роут
 *     ответит 401 (fail-closed) — это видно в health.
 *
 * Health: GET /health или /healthz → JSON со статусом каждой задачи.
 *
 * Production: те же задачи можно вести через crontab/host-планировщик —
 * реестр остаётся документацией контракта (метод/URL/заголовки).
 */

import http from "http";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import path from "path";

const PORT = 3031;
const NEXT_API_BASE = process.env.NEXT_API_URL || "http://127.0.0.1:3000";

// ===== Реестр =====

interface RegistryTask {
  name: string;
  enabled: boolean;
  description?: string;
  schedule:
    | { kind: "interval"; minutes: number }
    | { kind: "cron"; expr: string };
  target: {
    method: string;
    url: string;
    headers?: Record<string, string>;
    body?: string;
  };
  timeoutMs?: number;
}

interface Registry {
  tasks: RegistryTask[];
}

function loadRegistry(): Registry {
  const here = typeof import.meta.dir === "string"
    ? import.meta.dir
    : path.dirname(fileURLToPath(import.meta.url));
  const file = path.join(here, "cron-registry.json");
  const parsed = JSON.parse(readFileSync(file, "utf8")) as Registry;
  if (!Array.isArray(parsed.tasks)) throw new Error("cron-registry.json: tasks[] обязателен");
  return parsed;
}

// ===== CRON_SECRET (env → .env.local проекта) =====

function readCronSecretFromEnvLocal(): string {
  try {
    const here = typeof import.meta.dir === "string"
      ? import.meta.dir
      : path.dirname(fileURLToPath(import.meta.url));
    const envPath = path.resolve(here, "../../.env.local");
    const src = readFileSync(envPath, "utf8");
    const v = src.match(/^CRON_SECRET=(.*)$/m)?.[1]?.trim().replace(/^["']+|["']+$/g, "") ?? "";
    if (v && !v.startsWith("CHANGE_ME")) return v;
  } catch {
    // .env.local отсутствует — останемся без секрета
  }
  return "";
}

const CRON_SECRET = (process.env.CRON_SECRET || "").trim() || readCronSecretFromEnvLocal();

// ===== Cron-lite (5 полей) =====

type FieldSpec = { values: Set<number> };

function parseField(field: string, min: number, max: number): FieldSpec {
  const values = new Set<number>();
  for (const part of field.split(",")) {
    const stepMatch = part.match(/^\*\/(\d+)$/);
    if (stepMatch) {
      const step = Number(stepMatch[1]);
      if (!Number.isInteger(step) || step <= 0) throw new Error(`bad step: ${part}`);
      for (let v = min; v <= max; v += step) values.add(v);
      continue;
    }
    const rangeStepMatch = part.match(/^(\d+)-(\d+)\/(\d+)$/);
    if (rangeStepMatch) {
      const [, a, b, s] = rangeStepMatch;
      const start = Number(a), end = Number(b), step = Number(s);
      if (start < min || end > max || start > end || step <= 0) throw new Error(`bad range: ${part}`);
      for (let v = start; v <= end; v += step) values.add(v);
      continue;
    }
    const rangeMatch = part.match(/^(\d+)-(\d+)$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]), end = Number(rangeMatch[2]);
      if (start < min || end > max || start > end) throw new Error(`bad range: ${part}`);
      for (let v = start; v <= end; v++) values.add(v);
      continue;
    }
    const single = Number(part);
    if (!Number.isInteger(single) || single < min || single > max) {
      throw new Error(`bad value: ${part} (допустимо ${min}..${max})`);
    }
    values.add(single);
  }
  return { values };
}

interface CronSpec {
  minute: FieldSpec;
  hour: FieldSpec;
  dom: FieldSpec;
  month: FieldSpec;
  dow: FieldSpec;
}

function parseCron(expr: string): CronSpec {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) throw new Error(`cron-expr должен быть 5 полей: "${expr}"`);
  return {
    minute: parseField(parts[0], 0, 59),
    hour: parseField(parts[1], 0, 23),
    dom: parseField(parts[2], 1, 31),
    month: parseField(parts[3], 1, 12),
    dow: parseField(parts[4], 0, 6), // 0=вс (POSIX)
  };
}

function cronMatches(spec: CronSpec, d: Date): boolean {
  return (
    spec.minute.values.has(d.getMinutes()) &&
    spec.hour.values.has(d.getHours()) &&
    spec.month.values.has(d.getMonth() + 1) &&
    spec.dom.values.has(d.getDate()) &&
    spec.dow.values.has(d.getDay())
  );
}

// ===== Состояние задач =====

interface TaskState {
  task: RegistryTask;
  cron?: CronSpec;
  intervalMs?: number;
  nextRunAt: number; // epoch ms (interval)
  lastRunAt: number | null;
  lastStatus: "ok" | "http-error" | "error" | "skipped" | null;
  lastHttpStatus: number | null;
  lastError: string | null;
  running: boolean;
  lastStartedKey: string | null;
}

const states: TaskState[] = [];

function bootstrap(): void {
  const registry = loadRegistry();
  const now = Date.now();
  for (const task of registry.tasks) {
    if (!task?.name || !task?.target?.url) {
      console.warn("[cron-runner] задача без name/target.url пропущена:", JSON.stringify(task));
      continue;
    }
    try {
      if (task.schedule.kind === "cron") {
        states.push({
          task,
          cron: parseCron(task.schedule.expr),
          nextRunAt: now,
          lastRunAt: null,
          lastStatus: null,
          lastHttpStatus: null,
          lastError: null,
          running: false,
          lastStartedKey: null,
        });
      } else {
        const minutes = Number(task.schedule.minutes);
        if (!Number.isFinite(minutes) || minutes < 1) throw new Error("interval.minutes >= 1");
        states.push({
          task,
          intervalMs: minutes * 60_000,
          nextRunAt: now,
          lastRunAt: null,
          lastStatus: null,
          lastHttpStatus: null,
          lastError: null,
          running: false,
          lastStartedKey: null,
        });
      }
      console.info(
        `[cron-runner] задача «${task.name}» ${task.enabled ? "активна" : "ВЫКЛЮЧЕНА"}: ` +
        (task.schedule.kind === "cron" ? `cron "${task.schedule.expr}"` : `каждые ${task.schedule.minutes} мин`) +
        ` → ${task.target.method} ${task.target.url}`
      );
    } catch (e) {
      console.error(`[cron-runner] задача «${task?.name}» отброшена:`, e instanceof Error ? e.message : e);
    }
  }
}

// ===== Запуск задачи =====

async function runTask(state: TaskState, trigger: string): Promise<void> {
  const { task } = state;
  if (state.running) {
    console.warn(`[cron-runner] «${task.name}» ещё выполняется — пропуск (${trigger})`);
    state.lastStatus = "skipped";
    return;
  }
  state.running = true;
  state.lastRunAt = Date.now();
  const url = task.target.url.startsWith("http")
    ? task.target.url
    : `${NEXT_API_BASE}${task.target.url}`;
  try {
    const headers: Record<string, string> = { ...(task.target.headers || {}) };
    if (CRON_SECRET) headers["X-Cron-Secret"] = CRON_SECRET;
    else console.warn(`[cron-runner] CRON_SECRET не найден — «${task.name}» уйдёт без секрета (роут вернёт 401)`);
    const res = await fetch(url, {
      method: (task.target.method || "POST").toUpperCase(),
      headers,
      body: task.target.body ?? undefined,
      signal: AbortSignal.timeout(task.timeoutMs ?? 60_000),
    });
    state.lastHttpStatus = res.status;
    const text = (await res.text().catch(() => "")).slice(0, 300);
    if (res.ok) {
      state.lastStatus = "ok";
      state.lastError = null;
      console.info(`[cron-runner] «${task.name}» (${trigger}) → ${res.status} ${text}`);
    } else {
      state.lastStatus = "http-error";
      state.lastError = `HTTP ${res.status}: ${text}`;
      console.warn(`[cron-runner] «${task.name}» (${trigger}) → HTTP ${res.status}: ${text}`);
    }
  } catch (e) {
    state.lastStatus = "error";
    state.lastError = e instanceof Error ? e.message : String(e);
    console.error(`[cron-runner] «${task.name}» (${trigger}) ошибка:`, state.lastError);
  } finally {
    state.running = false;
  }
}

// ===== Планировщик =====

const TICK_MS = 20_000; // 20 c — точность до минуты с запасом
const firedKeys = new Set<string>();

function minuteKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

async function tick(): Promise<void> {
  const now = Date.now();
  const nowDate = new Date();
  for (const state of states) {
    if (!state.task.enabled) continue;

    let due = false;
    let trigger = "";
    if (state.cron) {
      const key = `${state.task.name}|${minuteKey(nowDate)}`;
      if (cronMatches(state.cron, nowDate) && !firedKeys.has(key)) {
        firedKeys.add(key);
        // Гигиена: ключи живут одну минуту — чистим всё, что старше
        if (firedKeys.size > 500) {
          const current = minuteKey(nowDate);
          for (const k of firedKeys) {
            if (!k.endsWith(current)) firedKeys.delete(k);
          }
        }
        due = true;
        trigger = "cron";
      }
    } else if (state.intervalMs) {
      if (now >= state.nextRunAt) {
        state.nextRunAt = now + state.intervalMs;
        due = true;
        trigger = "interval";
      }
    }
    if (due) await runTask(state, trigger);
  }
}

// ===== Health =====

function healthJson(): Record<string, unknown> {
  return {
    status: "ok",
    service: "cron-runner",
    port: PORT,
    cronSecretConfigured: Boolean(CRON_SECRET),
    nextApiBase: NEXT_API_BASE,
    tasks: states.map((s) => ({
      name: s.task.name,
      enabled: s.task.enabled,
      schedule:
        s.task.schedule.kind === "cron"
          ? { kind: "cron", expr: s.task.schedule.expr }
          : { kind: "interval", minutes: s.task.schedule.minutes },
      lastRunAt: s.lastRunAt ? new Date(s.lastRunAt).toISOString() : null,
      lastStatus: s.lastStatus,
      lastHttpStatus: s.lastHttpStatus,
      lastError: s.lastError,
      running: s.running,
    })),
    now: new Date().toISOString(),
  };
}

const httpServer = http.createServer((req, res) => {
  const url = (req.url || "/").split("?")[0];
  if (url === "/health" || url === "/healthz") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(healthJson()));
    return;
  }
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "not-found", hint: "GET /health" }));
});

bootstrap();
httpServer.listen(PORT, () => {
  console.info(`[cron-runner] health: http://127.0.0.1:${PORT}/health — задач: ${states.length}`);
});
setInterval(() => void tick(), TICK_MS);
// Первый тик сразу — interval-задачи выполняются при старте (auto-post идемпотентен)
void tick();
