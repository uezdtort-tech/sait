/**
 * GET /api/confectioner/calendar-feed.ics?u=<userId>&t=<token>
 *
 * Z-calendar (2026-12) — публичный ICS-фид расписания заказов кондитера
 * (RFC 5545). Его добавляют в Google / Яндекс / Apple календарь — расписание
 * доставок подтягивается автоматически. Собственная реализация, не копия.
 *
 * Событие на каждый заказ в окне ±2 месяца от текущей даты (кроме отменённых):
 *   SUMMARY     «Заказ №N — доставка (ФИО клиента)»
 *   DTSTART     delivery_date + delivery_time («HH:mm») или 10:00
 *   DURATION    1 час (доставка)
 *   DESCRIPTION статус, сумма
 *
 * Безопасность: доступ по stateless HMAC-токену (u + t) — см.
 * src/lib/calendar-feed.ts. Отдаёт расписание ТОЛЬКО владельца фида.
 * Внутренние данные (адрес, телефон, состав заказа) в фид НЕ попадают —
 * минимум приватного.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { verifyCalendarFeedToken, escapeIcsText, icsDateTime } from "@/lib/calendar-feed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface SupabaseError {
  message: string;
}

interface ConfectionerRow {
  id: string;
  businessName: string | null;
}

interface OrderRow {
  id: string;
  number: string;
  delivery_date: string;
  delivery_time: string | null;
  status: string | null;
  total: number;
  customer_id: string | null;
  user_id: string | null;
}

interface CustomerNameRow {
  id: string;
  name: string | null;
}

const FEED_WINDOW_DAYS = 60; // ±2 месяца
const DELIVERY_DURATION = "PT1H";
const DEFAULT_DELIVERY_HOUR = "10:00";
const CANCELLED = "CANCELLED";

const STATUS_LABELS: Record<string, string> = {
  PENDING: "Ожидает подтверждения",
  NEGOTIATING: "В переговорах",
  CONFIRMED: "Подтверждён",
  PREPARING: "Готовится",
  READY: "Готов",
  IN_DELIVERY: "В доставке",
  DELIVERED: "Доставлен",
  COMPLETED: "Выполнен",
};

function parseDeliveryStart(deliveryDateIso: string, deliveryTime: string | null): Date {
  const date = new Date(deliveryDateIso);
  const time = (deliveryTime || DEFAULT_DELIVERY_HOUR).trim();
  const match = time.match(/^(\d{1,2}):(\d{2})/);
  if (match) {
    date.setHours(Number(match[1]), Number(match[2]), 0, 0);
  } else {
    date.setHours(10, 0, 0, 0);
  }
  return date;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get("u") || "";
  const token = searchParams.get("t") || "";

  // Токен проверяем ДО любых запросов к БД (нет валидного — 404 без деталей)
  const valid = await verifyCalendarFeedToken(userId, token);
  if (!valid) {
    return NextResponse.json({ error: "Неверная ссылка фида" }, { status: 404 });
  }

  try {
    // Профиль кондитера — только для имени календаря (X-WR-CALNAME).
    // Нет профиля (юзер не кондитер, например) — фид без названия не нужен.
    const { data: conf, error: confErr } = await supabaseAdmin
      .from("confectioners")
      .select("id, businessName")
      .eq("userId", userId)
      .maybeSingle() as { data: ConfectionerRow | null; error: SupabaseError | null };

    if (confErr || !conf) {
      return NextResponse.json({ error: "Фид не найден" }, { status: 404 });
    }

    const windowStart = new Date(Date.now() - FEED_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    const windowEnd = new Date(Date.now() + FEED_WINDOW_DAYS * 24 * 60 * 60 * 1000);

    const { data: orders, error: ordersErr } = await supabaseAdmin
      .from("orders")
      .select("id, number, delivery_date, delivery_time, status, total, customer_id, user_id")
      // orders.confectioner_id = profiles.id кондитера (= u из токена)
      .eq("confectioner_id", userId)
      .neq("status", CANCELLED)
      .gte("delivery_date", windowStart.toISOString())
      .lte("delivery_date", windowEnd.toISOString())
      .order("delivery_date", { ascending: true }) as {
      data: OrderRow[] | null;
      error: SupabaseError | null;
    };

    if (ordersErr) {
      console.error("[confectioner/calendar-feed.ics] orders query failed:", ordersErr.message);
      return NextResponse.json({ error: "Ошибка фида" }, { status: 500 });
    }

    const rows = orders || [];

    // Имена клиентов (для SUMMARY) — один запрос по всем id
    const customerIds = [
      ...new Set(
        rows.map((r) => r.customer_id || r.user_id || "").filter(Boolean)
      ),
    ];
    const nameById = new Map<string, string>();
    // pgrst-шим не поддерживает in./or.-фильтры — точечные eq-запросы
    await Promise.all(
      customerIds.map(async (id) => {
        const { data, error } = await supabaseAdmin
          .from("profiles")
          .select("id, name")
          .eq("id", id)
          .maybeSingle() as {
          data: CustomerNameRow | CustomerNameRow[] | null;
          error: SupabaseError | null;
        };
        if (!error && data) {
          const row = Array.isArray(data) ? data[0] : data;
          if (row?.name) nameById.set(row.id, row.name);
        }
      })
    );

    // === Сборка ICS (RFC 5545) ===
    const lines: string[] = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Conditera//Z-Calendar Feed 1.0//RU",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      `X-WR-CALNAME:${escapeIcsText(`Заказы — ${conf.businessName || "кондитер"}`)}`,
      "X-WR-TIMEZONE:Europe/Moscow",
    ];

    const now = icsDateTime(new Date());
    for (const order of rows) {
      if (!order.delivery_date) continue;
      const start = parseDeliveryStart(order.delivery_date, order.delivery_time);
      const status = STATUS_LABELS[order.status || ""] || order.status || "";
      const customerId = order.customer_id || order.user_id;
      const customerName = customerId ? nameById.get(customerId) : undefined;
      const summary = `Заказ №${order.number} — доставка${customerName ? ` (${customerName})` : ""}`;
      lines.push(
        "BEGIN:VEVENT",
        `UID:${order.id}@conditera.ru`,
        `DTSTAMP:${now}`,
        `DTSTART:${icsDateTime(start)}`,
        `DURATION:${DELIVERY_DURATION}`,
        `SUMMARY:${escapeIcsText(summary)}`,
        `DESCRIPTION:${escapeIcsText(`Статус: ${status}. Сумма: ${order.total} руб.`)}`,
        "TRANSP:OPAQUE",
        "END:VEVENT"
      );
    }
    lines.push("END:VCALENDAR");

    const body = lines.join("\r\n");

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="conditera-orders.ics"',
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error(
      "[confectioner/calendar-feed.ics] unexpected error:",
      e instanceof Error ? e.message : String(e)
    );
    return NextResponse.json({ error: "Ошибка фида" }, { status: 500 });
  }
}
