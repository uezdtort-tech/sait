/**
 * GET /api/admin/n8n-workflows/runs?limit=20 — последние n8n-записи audit_log.
 *
 * Реальный «Recent runs» для вкладки «Автоматизация (n8n)» вместо
 * MOCK_RECENT_RUNS. Источник — public.audit_log, куда приложение пишет:
 *   • action = "n8n.dead-letter"  (src/lib/n8n.ts) — событие ConditeraEvent не
 *     было доставлено в n8n (webhook недоступен/таймаут); metadata =
 *     { type, payload, error, deadLetteredAt };
 *   • action = "n8n:<event>"      (src/app/api/webhooks/n8n/route.ts) — входящий
 *     вебхук от n8n-воркфлоу; metadata = { event, data, received_at }.
 * Фильтр: action ILIKE 'n8n%' (оба формата начинаются с «n8n»).
 *
 * status: dead-letter → "failed"; входящий вебхук → "success".
 *
 * Auth: ADMIN / SUPER_ADMIN (requireAnyRole) — как у соседних admin-API.
 */
import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { requireAnyRole } from "@/lib/role-guards";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export interface N8nRunRecord {
  id: string;
  /** created_at записи audit_log (ISO). */
  createdAt: string;
  /** action из audit_log: "n8n.dead-letter" или "n8n:<event>". */
  event: string;
  /** entity_id: тип события (order.created) для dead-letter, event для вебхука. */
  entityId: string | null;
  /** "failed" для dead-letter, "success" для доставленных вебхуков. */
  status: "success" | "failed";
  /** metadata JSONB — payload/error/deadLetteredAt либо event/data/received_at. */
  details: Record<string, unknown> | null;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Не авторизован" }, { status: 401 });
  }
  const guard = await requireAnyRole(user.id, ["ADMIN", "SUPER_ADMIN"]);
  if (guard) {
    return new NextResponse(guard.body, {
      status: guard.status,
      headers: guard.headers,
    });
  }

  // limit: 1..100, по умолчанию 20
  const rawLimit = Number(request.nextUrl.searchParams.get("limit"));
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1
    ? Math.min(Math.floor(rawLimit), 100)
    : 20;

  try {
    const { data, error } = await supabaseAdmin
      .from("audit_log")
      .select("id, action, entity_type, entity_id, metadata, created_at")
      .ilike("action", "n8n%")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      console.error("[admin/n8n-workflows/runs] query failed:", error.message);
      return NextResponse.json(
        { error: "Не удалось прочитать audit_log" },
        { status: 500 }
      );
    }

    const runs: N8nRunRecord[] = (data ?? []).map((row) => {
      const action = typeof row.action === "string" ? row.action : "n8n";
      const isDeadLetter = action === "n8n.dead-letter";
      return {
        id: String(row.id ?? ""),
        createdAt: typeof row.created_at === "string" ? row.created_at : new Date(0).toISOString(),
        event: action,
        entityId: typeof row.entity_id === "string" ? row.entity_id : null,
        status: isDeadLetter ? "failed" : "success",
        details:
          row.metadata && typeof row.metadata === "object"
            ? (row.metadata as Record<string, unknown>)
            : null,
      };
    });

    return NextResponse.json(
      { runs },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: unknown) {
    console.error("[admin/n8n-workflows/runs] unexpected:", (e as Error)?.message);
    return NextResponse.json(
      { error: "Внутренняя ошибка чтения запусков" },
      { status: 500 }
    );
  }
}
