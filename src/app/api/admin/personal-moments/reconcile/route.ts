/**
 * POST /api/admin/personal-moments/reconcile — ручная серверная сверка
 * заказов с Personal Moments (админ-триггер той же процедуры, что и cron).
 *
 * Находит заказы с metadata.personal_moment, проверяет владельца и снимок
 * товара, восстанавливает отсутствующую связь negotiations.order_id и
 * событие order.created (не создавая второй заказ). Отсутствующие
 * order_items — из серверного снимка; без снимка заказ помечается
 * «требуется безопасная сверка», НЕ притворяясь оформленным.
 *
 * Auth: AUTHENTICATED + ADMIN (lib/role-guards).
 * Тело (опционально): { limit?: number } — 1..500, default 100.
 */
import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { isAdmin } from "@/lib/role-guards";
import { handleRouteError } from "@/lib/http-helpers";
import { reconcilePersonalMomentOrders } from "@/lib/personal-moments";

export const runtime = "nodejs";

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(req);
    if (!user) {
      return NextResponse.json({ error: "Не авторизован" }, { status: 401 });
    }
    if (!(await isAdmin(user.id))) {
      return NextResponse.json({ error: "Требуются права администратора" }, { status: 403 });
    }

    const body = (await req.json().catch(() => null)) as { limit?: unknown } | null;
    const rawLimit = Number(body?.limit);
    const limit =
      Number.isFinite(rawLimit) && rawLimit >= 1 && rawLimit <= 500
        ? Math.round(rawLimit)
        : 100;

    const summary = await reconcilePersonalMomentOrders({
      limit,
      source: "app",
      actorId: user.id,
    });

    return NextResponse.json({ success: true, ...summary });
  } catch (error) {
    return handleRouteError(error, {
      route: "/api/admin/personal-moments/reconcile",
      component: "api",
      requestId: req.headers.get("x-request-id") ?? undefined,
    });
  }
}
