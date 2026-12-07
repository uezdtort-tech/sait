/**
 * GET /api/cron/personal-moments-reconcile — серверная сверка заказов с
 * Personal Moments (принятыми предложениями).
 *
 * Находит заказы с metadata.personal_moment (0099), проверяет владельца и
 * снимок товара, восстанавливает отсутствующую связь negotiations.order_id
 * и событие order.created, НЕ создавая второй заказ. Отсутствующие
 * order_items восстанавливаются из серверного снимка, а без снимка заказ
 * помечается «требуется безопасная сверка» (metadata.reconciliation) —
 * НЕ притворяется полностью оформленным.
 *
 * Идемпотентность: условные UPDATE + UNIQUE dedup_key событий (0060) —
 * повторные запуски безопасны, конкурентные запуски арбитрируются БД.
 *
 * Auth: X-Cron-Secret header (CRON_SECRET env var) — как escrow-release.
 * Запуск: cron каждые 30 минут (n8n или внешний scheduler).
 */
import { NextRequest, NextResponse } from "next/server";
import { APP_URL } from "@/lib/app-url";
import { verifyCronSecret, cronUnauthorized } from "@/lib/cron-auth";
import { reconcilePersonalMomentOrders } from "@/lib/personal-moments";

export const runtime = "nodejs";

const BATCH_LIMIT = 200;

export async function GET(req: NextRequest): Promise<NextResponse> {
  if (!verifyCronSecret(req)) {
    return new NextResponse(cronUnauthorized().body, {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const summary = await reconcilePersonalMomentOrders({
      limit: BATCH_LIMIT,
      source: "cron",
    });

    // Статус в /api/cron/status (non-blocking) — мониторинг сверки
    try {
      await fetch(`${APP_URL}/api/cron/status`, {
        method: "POST",
        headers: {
          "X-Cron-Secret": process.env.CRON_SECRET || "",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          workflow: "personal-moments-reconcile",
          status: summary.errors > 0 ? "partial" : "success",
          duration: 0,
          sent: summary.linksRestored + summary.itemsRestored,
        }),
      });
    } catch {
      // cron-status недоступен — не критично
    }

    return NextResponse.json(summary);
  } catch (error) {
    console.error(
      "GET /api/cron/personal-moments-reconcile error:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
