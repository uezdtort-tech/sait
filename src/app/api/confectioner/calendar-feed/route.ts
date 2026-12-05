/**
 * GET /api/confectioner/calendar-feed
 *
 * Z-calendar (2026-12) — выдаёт авторизованному кондитеру персональную
 * ссылку-фид расписания заказов (ICS) для добавления в Google / Яндекс /
 * Apple календарь. Собственная реализация (stateless HMAC-токен, без
 * миграций) — см. src/lib/calendar-feed.ts.
 *
 * Ответ:
 *   {
 *     feedUrl:    "/api/confectioner/calendar-feed.ics?u=…&t=…",  // относительный
 *     absoluteUrl:"https://…/api/confectioner/calendar-feed.ics?…", // для календарей
 *     googleUrl:  "https://calendar.google.com/calendar/r?cid=…",  // «добавить в Google»
 *     eventCount: 12,   // сколько заказов попадёт в фид (±2 мес)
 *   }
 *
 * Безопасность: GET + роль CONFECTIONER. Ссылка содержит персональный HMAC-
 * токен — показывается только владельцу (передавать третьим лицам нельзя:
 * фид отдаёт расписание владельца).
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/auth";
import { HttpError, handleRouteError } from "@/lib/http-helpers";
import { getCalendarFeedToken } from "@/lib/calendar-feed";
import { APP_URL } from "@/lib/app-url";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface SupabaseError {
  message: string;
}

// Окно фида: ±2 месяца от текущей даты (дальше события всё равно перегенерируются)
const FEED_WINDOW_DAYS = 60;

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(request);
    if (!user) throw new HttpError(401, "Не авторизован");
    if (!user.roles.includes("CONFECTIONER")) {
      throw new HttpError(403, "Только кондитер");
    }

    // orders.confectioner_id = profiles.id кондитера (user.id) — как во всех
    // v2-запросах дашборда (use-dashboards.ts). confectioners.id («c0») —
    // legacy-текстовый ключ, НЕ совпадающий с uuid заказов.

    const token = await getCalendarFeedToken(user.userId);
    const feedPath = `/api/confectioner/calendar-feed.ics?u=${encodeURIComponent(user.userId)}&t=${token}`;

    // Абсолютный URL: приоритет — канонический публичный origin из env (APP_URL,
    // prod = https://conditera.ru), fallback — origin запроса (dev).
    const requestOrigin = new URL(request.url).origin;
    const baseUrl = (APP_URL || "").trim() || requestOrigin;
    const absoluteUrl = `${baseUrl}${feedPath}`;
    const googleUrl = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(absoluteUrl)}`;

    // Сколько событий попадёт в фид (отменённые не считаем)
    const windowStart = new Date(Date.now() - FEED_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const { count, error: countErr } = await supabaseAdmin
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("confectioner_id", user.id)
      .neq("status", "CANCELLED")
      .gte("delivery_date", windowStart) as { count: number | null; error: SupabaseError | null };

    return NextResponse.json(
      {
        feedUrl: feedPath,
        absoluteUrl,
        googleUrl,
        eventCount: countErr ? null : count,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e) {
    return handleRouteError(e, {
      route: "/api/confectioner/calendar-feed",
      component: "api",
    });
  }
}
