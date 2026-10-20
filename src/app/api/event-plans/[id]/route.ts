/**
 * /api/event-plans/[id] — операции над одним планом (только владелец).
 *
 * GET    — план + items + totals.
 * PATCH  — поля плана: { title?, eventType?, eventDate?, city?, guestsCount?, budget?, status? }.
 * DELETE — удалить план (каскадно с items; FK ON DELETE CASCADE).
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/auth";
import { safeJsonBody } from "@/lib/http-helpers";

type PlanItemLike = { price_coplan: number | null; status: string };
type Totals = {
  itemsTotalCoplan: number;
  confirmedTotalCoplan: number;
  confirmedCount: number;
  activeCount: number;
};

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PLAN_STATUSES = ["planning", "completed", "cancelled"] as const;
const MAX_TITLE = 200;

/** Загружает план с проверкой владельца; возвращает null, если не найден/чужой. */
async function loadOwnedPlan(planId: string, userId: string) {
  const { data, error } = await supabaseAdmin
    .from("event_plans")
    .select("id, user_id")
    .eq("id", planId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.error("[event-plans/:id] load error:", error.message);
    return null;
  }
  return (data as { id: string; user_id: string } | null) ?? null;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  if (!user) return NextResponse.json({ error: "Необходима аутентификация" }, { status: 401 });
  const { id } = await params;

  const owned = await loadOwnedPlan(id, user.id);
  if (!owned) return NextResponse.json({ error: "План не найден" }, { status: 404 });

  const { data, error } = await supabaseAdmin
    .from("event_plans")
    .select("*, event_plan_items(*)")
    .eq("id", id)
    .maybeSingle();
  if (error || !data) {
    return NextResponse.json({ error: "План не найден" }, { status: 404 });
  }

  const { event_plan_items: items, ...plan } = data as Record<string, unknown> & {
    event_plan_items?: PlanItemLike[];
  };
  const itemList = items ?? [];
  const totals = computeTotalsSafe(itemList);
  return NextResponse.json({ plan: { ...plan, items: itemList, totals } });
}

// Локальная копия чистой функции сумм (каноническая — в ../route.ts, покрыта тестами)
function computeTotalsSafe(items: PlanItemLike[]): Totals {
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

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  if (!user) return NextResponse.json({ error: "Необходима аутентификация" }, { status: 401 });
  const { id } = await params;

  const owned = await loadOwnedPlan(id, user.id);
  if (!owned) return NextResponse.json({ error: "План не найден" }, { status: 404 });

  const { data: body, error: bodyErr } = await safeJsonBody<Record<string, unknown>>(request);
  if (bodyErr || !body) return NextResponse.json({ error: bodyErr || "Невалидное тело" }, { status: 400 });

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };

  if (body.title !== undefined) {
    const t = typeof body.title === "string" ? body.title.trim() : "";
    if (t.length < 1 || t.length > MAX_TITLE) {
      return NextResponse.json({ error: `title: 1..${MAX_TITLE} символов` }, { status: 422 });
    }
    patch.title = t;
  }
  if (body.eventType !== undefined) patch.event_type = typeof body.eventType === "string" && body.eventType.trim() ? body.eventType.trim().slice(0, 60) : null;
  if (body.eventDate !== undefined) {
    if (body.eventDate !== null && !(typeof body.eventDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.eventDate))) {
      return NextResponse.json({ error: "eventDate: формат YYYY-MM-DD или null" }, { status: 422 });
    }
    patch.event_date = body.eventDate;
  }
  if (body.city !== undefined) patch.city = typeof body.city === "string" && body.city.trim() ? body.city.trim().slice(0, 120) : null;
  if (body.guestsCount !== undefined) {
    if (body.guestsCount !== null && (typeof body.guestsCount !== "number" || body.guestsCount <= 0 || body.guestsCount > 100000)) {
      return NextResponse.json({ error: "guestsCount: положительное число ≤ 100000 или null" }, { status: 422 });
    }
    patch.guests_count = body.guestsCount === null ? null : Math.round(body.guestsCount);
  }
  if (body.budget !== undefined) {
    if (typeof body.budget !== "number" || body.budget < 0) {
      return NextResponse.json({ error: "budget: неотрицательное число (₽)" }, { status: 422 });
    }
    patch.budget_coplan = Math.min(Math.round(body.budget * 100), 10_000_000_000);
  }
  if (body.status !== undefined) {
    if (!(PLAN_STATUSES as readonly string[]).includes(String(body.status))) {
      return NextResponse.json({ error: `status: один из ${PLAN_STATUSES.join(", ")}` }, { status: 422 });
    }
    patch.status = body.status;
  }

  const { data, error } = await supabaseAdmin
    .from("event_plans")
    .update(patch)
    .eq("id", id)
    .eq("user_id", user.id)
    .select("*")
    .single();

  if (error) {
    console.error("[event-plans/:id PATCH] error:", error.message);
    return NextResponse.json({ error: "Не удалось обновить план" }, { status: 500 });
  }
  return NextResponse.json({ plan: data });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  if (!user) return NextResponse.json({ error: "Необходима аутентификация" }, { status: 401 });
  const { id } = await params;

  const owned = await loadOwnedPlan(id, user.id);
  if (!owned) return NextResponse.json({ error: "План не найден" }, { status: 404 });

  const { error } = await supabaseAdmin
    .from("event_plans")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) {
    console.error("[event-plans/:id DELETE] error:", error.message);
    return NextResponse.json({ error: "Не удалось удалить план" }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}
