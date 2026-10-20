/**
 * /api/event-plans — упрощённый Event Planner (Gate 19, Часть II §10).
 *
 * GET  — список планов текущего пользователя (+ вычисляемые суммы).
 * POST — создать план: { title, eventType?, eventDate?, city?, guestsCount?, budget? (₽) }.
 *
 * План объединяет компоненты праздника (items) со СВОИМИ статусами —
 * частично подтверждённое мероприятие является штатным состоянием.
 * Реальные платежи остаются в orders/payments: план финансового эффекта
 * не создаёт (только целевые суммы для планирования).
 *
 * Таблицы: event_plans / event_plan_items (миграция 0062, RLS owner-only;
 * API работает через supabaseAdmin и дублирует ownership-проверку явно).
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/auth";
import { safeJsonBody } from "@/lib/http-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_TITLE = 200;
const MAX_GUESTS = 100000;
const MAX_BUDGET_COPLAN = 10_000_000_000; // 100 млн ₽

export interface EventPlanItemRow {
  id: string;
  plan_id: string;
  item_type: string;
  ref_id: string | null;
  title: string;
  provider_role: string | null;
  price_coplan: number;
  status: string;
  notes: string | null;
}

export interface EventPlanRow {
  id: string;
  user_id: string;
  title: string;
  event_type: string | null;
  event_date: string | null;
  city: string | null;
  guests_count: number | null;
  budget_coplan: number;
  notes: string | null;
  status: string;
  event_plan_items?: EventPlanItemRow[];
}

/** Суммы по плану: активные (draft/requested/confirmed) и подтверждённые. */
export function computePlanTotals(items: EventPlanItemRow[]): {
  itemsTotalCoplan: number;
  confirmedTotalCoplan: number;
  confirmedCount: number;
  activeCount: number;
} {
  let itemsTotalCoplan = 0;
  let confirmedTotalCoplan = 0;
  let confirmedCount = 0;
  let activeCount = 0;
  for (const it of items) {
    if (it.status === "cancelled" || it.status === "declined") continue;
    activeCount += 1;
    itemsTotalCoplan += Number(it.price_coplan) || 0;
    if (it.status === "confirmed") {
      confirmedCount += 1;
      confirmedTotalCoplan += Number(it.price_coplan) || 0;
    }
  }
  return { itemsTotalCoplan, confirmedTotalCoplan, confirmedCount, activeCount };
}

/** GET: список планов пользователя с items и суммами. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Необходима аутентификация" }, { status: 401 });
  }

  const { data, error } = await supabaseAdmin
    .from("event_plans")
    .select("*, event_plan_items(*)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    console.error("[event-plans GET] query error:", error.message);
    return NextResponse.json({ error: "Ошибка загрузки планов" }, { status: 500 });
  }

  const plans = (data as EventPlanRow[] | null) ?? [];
  return NextResponse.json({
    plans: plans.map((p) => {
      const items = p.event_plan_items ?? [];
      const { event_plan_items: _omit, ...plan } = p;
      return { ...plan, items, totals: computePlanTotals(items) };
    }),
  });
}

/** POST: создать план. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Необходима аутентификация" }, { status: 401 });
  }

  const { data: body, error: bodyErr } = await safeJsonBody<Record<string, unknown>>(request);
  if (bodyErr || !body) {
    return NextResponse.json({ error: bodyErr || "Невалидное тело" }, { status: 400 });
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (title.length < 1 || title.length > MAX_TITLE) {
    return NextResponse.json({ error: `title обязателен (1..${MAX_TITLE} символов)` }, { status: 422 });
  }

  const eventType = typeof body.eventType === "string" && body.eventType.trim() ? body.eventType.trim().slice(0, 60) : null;
  const eventDate = typeof body.eventDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.eventDate) ? body.eventDate : null;
  const city = typeof body.city === "string" && body.city.trim() ? body.city.trim().slice(0, 120) : null;
  const guestsCount =
    typeof body.guestsCount === "number" && Number.isFinite(body.guestsCount) && body.guestsCount > 0 && body.guestsCount <= MAX_GUESTS
      ? Math.round(body.guestsCount)
      : null;
  // Бюджет приходит в рублях → копейки (копеечная арифметика сервером)
  const budgetCoplan =
    typeof body.budget === "number" && Number.isFinite(body.budget) && body.budget >= 0
      ? Math.min(Math.round(body.budget * 100), MAX_BUDGET_COPLAN)
      : 0;

  const { data, error } = await supabaseAdmin
    .from("event_plans")
    .insert({
      user_id: user.id,
      title,
      event_type: eventType,
      event_date: eventDate,
      city,
      guests_count: guestsCount,
      budget_coplan: budgetCoplan,
      status: "planning",
    })
    .select("*")
    .single();

  if (error) {
    console.error("[event-plans POST] insert error:", error.message);
    return NextResponse.json({ error: "Не удалось создать план" }, { status: 500 });
  }

  const plan = data as EventPlanRow;
  return NextResponse.json({ plan: { ...plan, items: [], totals: computePlanTotals([]) } }, { status: 201 });
}
