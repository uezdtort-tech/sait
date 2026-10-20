/**
 * GET  /api/cron/status            — list recent cron run logs
 * POST /api/cron/status            — record a cron run (called by n8n after each workflow)
 *
 * Stores the most recent 50 cron run summaries in a `site_settings` row
 * (key: cron_runs) — чтение/запись через общий модуль src/lib/cron-runs.ts
 * (его же напрямую вызывают серверные cron-роуты вместо HTTP self-call,
 * Gate 20 G9.8), so the admin dashboard can show execution history.
 *
 * Auth:
 *   • POST — только X-Cron-Secret (CRON_SECRET env var);
 *   • GET  — X-Cron-Secret ИЛИ admin-сессия с ролью ADMIN/SUPER_ADMIN
 *     (Gate 20: прежде достаточно было наличия любого Authorization-заголовка).
 *
 * Соответствует таблице: site_settings (миграция 0001)
 */
import { NextRequest, NextResponse } from "next/server";
import {
  verifyCronSecret,
  cronUnauthorized,
} from "@/lib/cron-auth";
import {
  loadCronRuns,
  recordCronRun,
  type CronRunRecord,
} from "@/lib/cron-runs";
import { getUserFromRequest } from "@/lib/auth";
import { requireAnyRole } from "@/lib/role-guards";

export const runtime = "nodejs";

/**
 * GET /api/cron/status — вернуть список последних cron runs.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  if (!verifyCronSecret(req)) {
    const user = await getUserFromRequest(req);
    if (!user) {
      return new NextResponse(cronUnauthorized().body, {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }
    const guard = await requireAnyRole(user.id, ["ADMIN", "SUPER_ADMIN"]);
    if (guard) return guard as unknown as NextResponse;
  }

  try {
    const runs = await loadCronRuns();
    return NextResponse.json({ runs, total: runs.length });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("GET /api/cron/status error:", message);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

/**
 * POST /api/cron/status — записать cron run в лог.
 * Тело запроса:
 *  {
 *    "workflow": "abandoned-cart",
 *    "status": "success",
 *    "duration": 1234,
 *    "sent": 15,
 *    "notified": 14,
 *    "errorMessage": null
 *  }
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  if (!verifyCronSecret(req)) {
    return new NextResponse(cronUnauthorized().body, {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const body = await req.json();
    const run = {
      workflow: String(body.workflow || "unknown"),
      status: (["success", "failed", "running"].includes(body.status)
        ? body.status
        : "success") as CronRunRecord["status"],
      duration: typeof body.duration === "number" ? body.duration : undefined,
      sent: typeof body.sent === "number" ? body.sent : undefined,
      notified: typeof body.notified === "number" ? body.notified : undefined,
      totalPoints: typeof body.totalPoints === "number" ? body.totalPoints : undefined,
      errorMessage: typeof body.errorMessage === "string" ? body.errorMessage : undefined,
    };

    await recordCronRun(run);

    return NextResponse.json({ success: true, run: { ...run, timestamp: new Date().toISOString() } });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("POST /api/cron/status error:", message);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
