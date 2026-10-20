/**
 * /api/event-plans/[id]/items — компоненты плана мероприятия.
 *
 * POST — добавить компонент: { itemType, title, refId?, providerRole?,
 *          price? (₽), status?, notes? }.
 *        У каждого компонента СВОЙ статус — план может быть частично
 *        подтверждён (штатный сценарий Gate 19 §10).
 *
 * Финансового эффекта нет: только целевые суммы для планирования.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/auth";
import { safeJsonBody } from "@/lib/http-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ITEM_TYPES = ["service", "venue", "product", "inquiry", "custom"] as const;
const ITEM_STATUSES = ["draft", "requested", "confirmed", "declined", "cancelled"] as const;
const MAX_TITLE = 200;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  if (!user) return NextResponse.json({ error: "Необходима аутентификация" }, { status: 401 });
  const { id } = await params;

  // Ownership-проверка плана (RLS-дубль для admin-клиента)
  const { data: owned, error: ownedErr } = await supabaseAdmin
    .from("event_plans")
    .select("id, user_id")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (ownedErr) {
    console.error("[event-plans items POST] ownership error:", ownedErr.message);
    return NextResponse.json({ error: "Ошибка проверки плана" }, { status: 500 });
  }
  if (!owned) return NextResponse.json({ error: "План не найден" }, { status: 404 });

  const { data: body, error: bodyErr } = await safeJsonBody<Record<string, unknown>>(request);
  if (bodyErr || !body) return NextResponse.json({ error: bodyErr || "Невалидное тело" }, { status: 400 });

  const itemType = String(body.itemType ?? "custom");
  if (!(ITEM_TYPES as readonly string[]).includes(itemType)) {
    return NextResponse.json({ error: `itemType: один из ${ITEM_TYPES.join(", ")}` }, { status: 422 });
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (title.length < 1 || title.length > MAX_TITLE) {
    return NextResponse.json({ error: `title обязателен (1..${MAX_TITLE} символов)` }, { status: 422 });
  }

  const status = body.status === undefined ? "draft" : String(body.status);
  if (!(ITEM_STATUSES as readonly string[]).includes(status)) {
    return NextResponse.json({ error: `status: один из ${ITEM_STATUSES.join(", ")}` }, { status: 422 });
  }

  const price = typeof body.price === "number" && Number.isFinite(body.price) && body.price >= 0 ? body.price : 0;

  const { data, error } = await supabaseAdmin
    .from("event_plan_items")
    .insert({
      plan_id: id,
      item_type: itemType,
      ref_id: typeof body.refId === "string" && body.refId.trim() ? body.refId.trim().slice(0, 100) : null,
      title,
      provider_role: typeof body.providerRole === "string" && body.providerRole.trim() ? body.providerRole.trim().slice(0, 40) : null,
      price_coplan: Math.min(Math.round(price * 100), 10_000_000_000),
      status,
      notes: typeof body.notes === "string" && body.notes.trim() ? body.notes.trim().slice(0, 2000) : null,
    })
    .select("*")
    .single();

  if (error) {
    console.error("[event-plans items POST] insert error:", error.message);
    return NextResponse.json({ error: "Не удалось добавить компонент" }, { status: 500 });
  }
  return NextResponse.json({ item: data }, { status: 201 });
}
