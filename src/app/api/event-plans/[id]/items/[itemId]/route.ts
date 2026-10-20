/**
 * /api/event-plans/[id]/items/[itemId] — один компонент плана.
 *
 * PATCH  — { title?, price?, status?, notes? }.
 *          Переходы статусов (Gate 19 §10): draft→requested→confirmed|declined;
 *          cancelled — терминальный; declined/rejected компонент можно
 *          перевести обратно в requested (повторная заявка).
 * DELETE — убрать компонент из плана.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/auth";
import { safeJsonBody } from "@/lib/http-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ITEM_STATUSES = ["draft", "requested", "confirmed", "declined", "cancelled"] as const;
const MAX_TITLE = 200;

/** Разрешённые переходы: cancelled терминален, остальные комбинации валидны. */
export function isItemStatusTransitionAllowed(from: string, to: string): boolean {
  if (!(ITEM_STATUSES as readonly string[]).includes(to)) return false;
  if (from === "cancelled") return false;
  if (from === to) return false;
  return true;
}

async function loadOwnedItem(planId: string, itemId: string, userId: string) {
  // Ownership без экзотики: сначала план (владелец), затем компонент (план совпадает)
  const { data: plan, error: planErr } = await supabaseAdmin
    .from("event_plans")
    .select("id")
    .eq("id", planId)
    .eq("user_id", userId)
    .maybeSingle();
  if (planErr) {
    console.error("[event-plan item] plan load error:", planErr.message);
    return null;
  }
  if (!plan) return null;
  const { data: item, error: itemErr } = await supabaseAdmin
    .from("event_plan_items")
    .select("id, plan_id, status")
    .eq("id", itemId)
    .eq("plan_id", planId)
    .maybeSingle();
  if (itemErr) {
    console.error("[event-plan item] item load error:", itemErr.message);
    return null;
  }
  return (item as { id: string; plan_id: string; status: string } | null) ?? null;
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; itemId: string }> }
): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  if (!user) return NextResponse.json({ error: "Необходима аутентификация" }, { status: 401 });
  const { id, itemId } = await params;

  const item = await loadOwnedItem(id, itemId, user.id);
  if (!item) return NextResponse.json({ error: "Компонент не найден" }, { status: 404 });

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
  if (body.price !== undefined) {
    if (typeof body.price !== "number" || body.price < 0) {
      return NextResponse.json({ error: "price: неотрицательное число (₽)" }, { status: 422 });
    }
    patch.price_coplan = Math.min(Math.round(body.price * 100), 10_000_000_000);
  }
  if (body.status !== undefined) {
    const to = String(body.status);
    if (!isItemStatusTransitionAllowed(item.status, to)) {
      return NextResponse.json(
        { error: `недопустимый переход статуса ${item.status} → ${to}` },
        { status: 422 }
      );
    }
    patch.status = to;
  }
  if (body.notes !== undefined) {
    patch.notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim().slice(0, 2000) : null;
  }

  const { data, error } = await supabaseAdmin
    .from("event_plan_items")
    .update(patch)
    .eq("id", itemId)
    .eq("plan_id", id)
    .select("*")
    .single();

  if (error) {
    console.error("[event-plan item PATCH] error:", error.message);
    return NextResponse.json({ error: "Не удалось обновить компонент" }, { status: 500 });
  }
  return NextResponse.json({ item: data });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; itemId: string }> }
): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  if (!user) return NextResponse.json({ error: "Необходима аутентификация" }, { status: 401 });
  const { id, itemId } = await params;

  const item = await loadOwnedItem(id, itemId, user.id);
  if (!item) return NextResponse.json({ error: "Компонент не найден" }, { status: 404 });

  const { error } = await supabaseAdmin
    .from("event_plan_items")
    .delete()
    .eq("id", itemId)
    .eq("plan_id", id);

  if (error) {
    console.error("[event-plan item DELETE] error:", error.message);
    return NextResponse.json({ error: "Не удалось удалить компонент" }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}
