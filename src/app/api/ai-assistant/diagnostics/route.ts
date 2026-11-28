/**
 * GET /api/ai-assistant/diagnostics — диагностика цепочки AI-ассистента (admin-only).
 *
 * Зачем: на self-hosted проде симптом «Ошибка при создании диалога» (HTTP 500
 * из /api/ai-assistant/chat) не позволяет увидеть причину обычному пользователю.
 * Этот эндпоинт проверяет всю цепочку до реального INSERT и возвращает
 * структурированный отчёт, по которому видна точная причина:
 *
 *   1. db          — соединение с Postgres напрямую (pg) + latency
 *   2. table       — таблица ai_assistant_conversations: существование и колонки
 *   3. logs_table  — таблица ai_assistant_logs (нефатально: лог может не писаться)
 *   4. enum        — тип user_role: значения, которых не хватает
 *   5. orphans     — profiles без строки в auth.users (кандидаты в FK violation)
 *   6. insert_probe— реальный INSERT ... BEGIN/ROLLBACK (главная проба: если
 *                    она прошла — диалог создаётся для любого валидного юзера)
 *   7. ai_providers— Ollama (проба /api/tags) и z-ai SDK (форма экспорта)
 *   8. counts      — сколько диалогов/логов накоплено
 *
 * Ничего секретного не раскрывает: без паролей/ключей/токенов; тексты ошибок
 * Postgres показываются только админу (эндпоинт admin-only).
 *
 * Auth: роль ADMIN или SUPER_ADMIN. Используется ЕДИНЫЙ auth-контракт
 * getUserFromRequest (cookie cd_session / Bearer / sb-*-auth-token) — он
 * работает и с dev-заглушкой GoTrue, и на проде с реальным GoTrue
 * (requireAdmin из @/lib/supabase/auth понимает только GoTrue-сессии).
 */

import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { getAiAgentConfig } from "@/lib/ai-config";
import { getPool } from "@/lib/postgrest/pool";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface CheckOk {
  status: "ok";
  data: Record<string, unknown>;
}
interface CheckFail {
  status: "fail" | "warn";
  error: string;
  data?: Record<string, unknown>;
}
type Check = CheckOk | CheckFail;

/** Роли, которые виджет может передать как role_context (совпадают с UI). */
const ROLE_CONTEXT_USED = [
  "CUSTOMER", "CONFECTIONER", "COURIER", "SUPPLIER", "ADMIN", "FRANCHISEE",
];

/**
 * Выполнить блок запросов на каноническом пуле приложения (тот же путь,
 * что использует PostgREST-шим — единая точка подключения к БД).
 */
async function withPg<T>(
  fn: (client: import("pg").PoolClient) => Promise<T>
): Promise<{ result?: T; error?: string }> {
  const pool = getPool();
  const client = await pool.connect();
  try {
    return { result: await fn(client) };
  } catch (err) {
    return { error: (err as Error).message };
  } finally {
    client.release();
  }
}

export async function GET(request: Request): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  const isStaff =
    user &&
    (user.roles.includes("ADMIN") || user.roles.includes("SUPER_ADMIN"));
  if (!user || !isStaff) {
    return NextResponse.json(
      { error: "Требуется роль ADMIN или SUPER_ADMIN" },
      { status: 401 }
    );
  }
  const admin = user;

  const checks: Record<string, Check> = {};

  // === 1-5, 8: пробы через прямой pg (каталоги недоступны через PostgREST) ===
  const db = await withPg(async (c) => {
    // 1. Соединение
    const t0 = Date.now();
    await c.query("SELECT 1");
    const latencyMs = Date.now() - t0;

    // 2. Таблица диалогов
    const cols = await c.query(
      `SELECT column_name, data_type, is_nullable
         FROM information_schema.columns
        WHERE table_schema='public' AND table_name='ai_assistant_conversations'
        ORDER BY ordinal_position`
    );
    // 3. Таблица логов
    const logs = await c.query(
      `SELECT COUNT(*)::int AS n FROM information_schema.tables
        WHERE table_schema='public' AND table_name='ai_assistant_logs'`
    );
    // 4. Enum user_role
    const enumRows = await c.query(
      `SELECT e.enumlabel FROM pg_enum e
         JOIN pg_type t ON t.oid = e.enumtypid
        WHERE t.typname='user_role' ORDER BY e.enumsortorder`
    );
    const enumValues: string[] = enumRows.rows.map(
      (r) => String((r as { enumlabel?: string }).enumlabel ?? "")
    );
    const missingRoles = ROLE_CONTEXT_USED.filter((r) => !enumValues.includes(r));

    // 5. Profiles без auth.users (FK violation candidates)
    const orphans = await c.query(
      `SELECT COUNT(*)::int AS n FROM profiles p
         LEFT JOIN auth.users au ON au.id = p.id
        WHERE au.id IS NULL`
    );
    // Список (до 5 штук) — для точечного ремонта
    const orphanCount = (orphans.rows[0] as { n?: number } | undefined)?.n ?? 0;
    const orphanList = orphanCount > 0
      ? await c.query(
          `SELECT p.id, p.email FROM profiles p
             LEFT JOIN auth.users au ON au.id = p.id
            WHERE au.id IS NULL LIMIT 5`
        )
      : { rows: [] as { id: string; email: string }[] };

    // 8. Счётчики
    const conversationsTableExists = cols.rows.length > 0;
    const counts = conversationsTableExists
      ? await c.query(
          `SELECT
             (SELECT COUNT(*)::int FROM ai_assistant_conversations) AS conversations,
             (SELECT CASE WHEN to_regclass('public.ai_assistant_logs') IS NOT NULL
                          THEN (SELECT COUNT(*)::int FROM ai_assistant_logs) ELSE 0 END) AS logs`
        )
      : { rows: [{ conversations: 0, logs: 0 }] };

    return {
      latencyMs,
      columns: cols.rows.map(
        (r) => String((r as { column_name?: string }).column_name ?? "")
      ),
      logsTableExists: ((logs.rows[0] as { n?: number } | undefined)?.n ?? 0) > 0,
      enumValues,
      missingRoles,
      orphanCount,
      orphanSample: orphanList.rows,
      counts: counts.rows[0],
    };
  });

  if (db.error) {
    checks.db = { status: "fail", error: db.error };
  } else {
    const d = db.result!;
    const expected = ["id", "user_id", "role_context", "title", "message_count", "last_message_at", "is_archived", "metadata"];
    const missingCols = expected.filter((c) => !d.columns.includes(c));
    checks.db = { status: "ok", data: { latency_ms: d.latencyMs } };
    checks.table = d.columns.length === 0
      ? { status: "fail", error: "Таблица ai_assistant_conversations не существует — миграции не применены (см. 0012/0088)" }
      : missingCols.length
        ? { status: "fail", error: `Отсутствуют колонки: ${missingCols.join(", ")}`, data: { columns: d.columns } }
        : { status: "ok", data: { columns: d.columns } };
    checks.logs_table = d.logsTableExists
      ? { status: "ok", data: { exists: true } }
      : { status: "warn", error: "Таблица ai_assistant_logs отсутствует — логи запросов не сохраняются (чат продолжает работать)" };
    checks.enum = d.missingRoles.length
      ? { status: "fail", error: `В enum user_role нет значений: ${d.missingRoles.join(", ")}`, data: { values: d.enumValues } }
      : { status: "ok", data: { total: d.enumValues.length } };
    checks.orphans = d.orphanCount > 0
      ? {
          status: "fail",
          error: `${d.orphanCount} profile(s) без строки в auth.users — для них INSERT диалога падает с FK violation (23503)`,
          data: { sample: d.orphanSample },
        }
      : { status: "ok", data: { count: 0 } };
    checks.counts = { status: "ok", data: d.counts as Record<string, unknown> };
  }

  // === 6. insert_probe — реальный INSERT с откатом (главная проба) ===
  if (db.result && db.result.columns.length > 0 && db.result.orphanCount === 0) {
    const probe = await withPg(async (c) => {
      await c.query("BEGIN");
      try {
        // Пользователь-админ гарантированно существует в auth.users (прошёл
        // auth-проверку), поэтому его id безопасен для пробы.
        const res = await c.query(
          `INSERT INTO ai_assistant_conversations
             (user_id, role_context, title, message_count, last_message_at, is_archived, metadata)
           VALUES ($1, 'ADMIN', 'diagnostics-probe (откатывается)', 0, now(), false, '{"probe":true}'::jsonb)
           RETURNING id`,
          [admin.id]
        );
        return { insertedId: res.rows[0]?.id };
      } finally {
        await c.query("ROLLBACK");
      }
    });
    if (probe.error) {
      checks.insert_probe = { status: "fail", error: probe.error };
    } else {
      checks.insert_probe = {
        status: "ok",
        data: { inserted_id: probe.result!.insertedId, rolled_back: true },
      };
    }
  } else {
    checks.insert_probe = {
      status: "warn",
      error: "Проба пропущена: таблица отсутствует или есть profiles-сироты (сначала исправить)",
    };
  }

  // === 7. AI-провайдеры ===
  const cfg = getAiAgentConfig();
  const providers: Record<string, unknown> = {
    order: cfg.order,
    ollama: cfg.ollama.baseUrl
      ? await probeOllama(cfg.ollama.baseUrl)
      : { configured: false, detail: "OLLAMA_BASE_URL не задан" },
    zai: await probeZai(),
  };
  checks.ai_providers = { status: "ok", data: providers as Record<string, unknown> };

  // Итог: fail в критичных пробах = нездорово
  const criticalFails = ["db", "table", "enum", "orphans", "insert_probe"]
    .filter((k) => checks[k]?.status === "fail");

  return NextResponse.json({
    healthy: criticalFails.length === 0,
    critical_failures: criticalFails,
    hint:
      criticalFails.length > 0
        ? "Диалоги не будут создаваться, пока не устранены критичные отказы. " +
          "Быстрый ремонт: применить миграцию supabase/migrations/0088_ai_assistant_repair.sql (идемпотентна)."
        : "Цепочка создания диалога исправна. Если чат всё же не отвечает — смотрите checks.ai_providers.",
    checks,
    docs: "Симптом «Ошибка при создании диалога» = fail в db/table/enum/orphans/insert_probe. Ollama влияет только на качество ответа, НЕ на создание диалога.",
  });
}

async function probeOllama(baseUrl: string): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(`${baseUrl}/api/tags`, { signal: controller.signal });
    if (!res.ok) return { configured: true, reachable: false, detail: `HTTP ${res.status}` };
    const tags = (await res.json()) as { models?: { name: string }[] };
    return {
      configured: true,
      reachable: true,
      models: (tags.models || []).map((m) => m.name).slice(0, 10),
    };
  } catch (err) {
    return { configured: true, reachable: false, detail: (err as Error).message };
  } finally {
    clearTimeout(timer);
  }
}

async function probeZai(): Promise<Record<string, unknown>> {
  try {
    const mod = (await import("z-ai-web-dev-sdk").catch(() => null)) as any;
    const ZAI = mod?.default ?? mod;
    if (!ZAI || typeof ZAI.create !== "function") {
      return { configured: true, usable: false, detail: "экспорт default.create не найден" };
    }
    return { configured: true, usable: true };
  } catch (err) {
    return { configured: true, usable: false, detail: (err as Error).message };
  }
}
