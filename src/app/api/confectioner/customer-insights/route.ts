/**
 * GET /api/confectioner/customer-insights
 *
 * Z-clients (2026-12) — CRM-аналитика клиентов кондитера. Собственная
 * реализация «трендов клиентов» (этого модуля на площадке не было; внешний
 * аналог не копировался — агрегации и метрики спроектированы под нашу
 * модель заказов):
 *
 *   summary:
 *     - totalCustomers     — всего уникальных клиентов
 *     - repeatCustomers    — клиентов с 2+ заказами (повторные)
 *     - newThisMonth       — новые за последние 30 дней
 *     - avgCheck           — средний чек по всем заказам
 *     - retentionPercent   — доля повторных, %
 *     - totalRevenue       — выручка по неотменённым заказам
 *   customers[] (топ по LTV, до 100):
 *     - id, name, email, avatar, city
 *     - ordersCount, totalSpent (LTV), avgCheck
 *     - firstOrderAt, lastOrderAt, cancelledCount
 *
 * Безопасность:
 *   • GET: требует роль CONFECTIONER; видит только СВОИХ клиентов.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/auth";
import { HttpError, handleRouteError } from "@/lib/http-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface SupabaseError {
  message: string;
}

interface OrderRow {
  id: string;
  total: number;
  status: string | null;
  created_at: string;
  customer_id: string | null;
  user_id: string | null;
}

interface ProfileRow {
  id: string;
  name: string | null;
  email: string | null;
  avatar_url: string | null;
  city: string | null;
}

export interface CustomerInsight {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  city: string | null;
  ordersCount: number;
  totalSpent: number;
  avgCheck: number;
  cancelledCount: number;
  firstOrderAt: string;
  lastOrderAt: string;
  repeat: boolean;
}

export interface CustomerInsightsResponse {
  summary: {
    totalCustomers: number;
    repeatCustomers: number;
    newThisMonth: number;
    avgCheck: number;
    retentionPercent: number;
    totalRevenue: number;
  };
  customers: CustomerInsight[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const NEW_CUSTOMER_WINDOW_DAYS = 30;
const CANCELLED_STATUSES = new Set(["CANCELLED", "REFUNDED"]);
const MAX_CUSTOMERS = 100;

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(request);
    if (!user) throw new HttpError(401, "Не авторизован");
    if (!user.roles.includes("CONFECTIONER")) {
      throw new HttpError(403, "Только кондитер");
    }

    // Профиль кондитера для заголовка не нужен — заказы привязаны к
    // profiles.id кондитера (orders.confectioner_id = user.id, как во всех
    // v2-запросах дашборда use-dashboards.ts). confectioners.id («c0») —
    // legacy-текстовый ключ, НЕ совпадающий с uuid заказов.

    // Все заказы кондитера (по возрастанию даты — первый заказ = первый элемент)
    const { data: orders, error: ordersErr } = await supabaseAdmin
      .from("orders")
      .select("id, total, status, created_at, customer_id, user_id")
      .eq("confectioner_id", user.id)
      .order("created_at", { ascending: true }) as {
      data: OrderRow[] | null;
      error: SupabaseError | null;
    };

    if (ordersErr) {
      console.error("[confectioner/customer-insights] orders query failed:", ordersErr.message);
      throw new HttpError(500, "Не удалось загрузить заказы");
    }

    const rows = orders || [];

    // === Агрегация по клиентам ===
    const byCustomer = new Map<
      string,
      { ordersCount: number; totalSpent: number; cancelledCount: number; first: string; last: string }
    >();
    for (const row of rows) {
      // PG-drift: старые заказы хранят клиента в user_id, новые — в customer_id
      const customerId = row.customer_id || row.user_id;
      if (!customerId) continue;
      const bucket = byCustomer.get(customerId) ?? {
        ordersCount: 0,
        totalSpent: 0,
        cancelledCount: 0,
        first: row.created_at,
        last: row.created_at,
      };
      bucket.ordersCount += 1;
      if (!CANCELLED_STATUSES.has(row.status || "")) bucket.totalSpent += row.total || 0;
      if (row.status === "CANCELLED") bucket.cancelledCount += 1;
      if (row.created_at < bucket.first) bucket.first = row.created_at;
      if (row.created_at > bucket.last) bucket.last = row.created_at;
      byCustomer.set(customerId, bucket);
    }

    // Профили клиентов. ВАЖНО: pgrst-шим локального рантайма не поддерживает
    // in./or.-фильтры (возвращает пусто молча) — делаем точечные eq-запросы.
    const customerIds = [...byCustomer.keys()];
    const profiles = new Map<string, ProfileRow>();
    await Promise.all(
      customerIds.map(async (id) => {
        const { data, error } = await supabaseAdmin
          .from("profiles")
          // PG-drift: колонка называется avatar_url (не avatar)
          .select("id, name, email, avatar_url, city")
          .eq("id", id)
          .maybeSingle() as {
          data: ProfileRow[] | ProfileRow | null;
          error: SupabaseError | null;
        };
        if (!error && data) {
          const row = Array.isArray(data) ? data[0] : data;
          if (row) profiles.set(row.id, row);
        }
      })
    );

    const customers: CustomerInsight[] = customerIds.map((id) => {
      const bucket = byCustomer.get(id)!;
      const profile = profiles.get(id);
      return {
        id,
        name: profile?.name || "Клиент",
        email: profile?.email || "",
        avatar: profile?.avatar_url || null,
        city: profile?.city || null,
        ordersCount: bucket.ordersCount,
        totalSpent: bucket.totalSpent,
        avgCheck: bucket.ordersCount > 0 ? Math.round(bucket.totalSpent / bucket.ordersCount) : 0,
        cancelledCount: bucket.cancelledCount,
        firstOrderAt: bucket.first,
        lastOrderAt: bucket.last,
        repeat: bucket.ordersCount >= 2,
      };
    });

    // Топ по LTV
    customers.sort((a, b) => b.totalSpent - a.totalSpent);
    const top = customers.slice(0, MAX_CUSTOMERS);

    // === Summary ===
    const monthAgoIso = new Date(Date.now() - NEW_CUSTOMER_WINDOW_DAYS * DAY_MS).toISOString();
    const nonCancelled = rows.filter((r) => !CANCELLED_STATUSES.has(r.status || ""));
    const totalRevenue = nonCancelled.reduce((sum, r) => sum + (r.total || 0), 0);
    const repeatCustomers = customers.filter((c) => c.repeat).length;
    const newThisMonth = customers.filter((c) => c.firstOrderAt >= monthAgoIso).length;

    const response: CustomerInsightsResponse = {
      summary: {
        totalCustomers: customers.length,
        repeatCustomers,
        newThisMonth,
        avgCheck: nonCancelled.length > 0 ? Math.round(totalRevenue / nonCancelled.length) : 0,
        retentionPercent:
          customers.length > 0 ? Math.round((repeatCustomers / customers.length) * 100) : 0,
        totalRevenue,
      },
      customers: top,
    };

    return NextResponse.json(response, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return handleRouteError(e, {
      route: "/api/confectioner/customer-insights",
      component: "api",
    });
  }
}
