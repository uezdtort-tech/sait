/**
 * PATCH  /api/admin/knowledge-base/[id] — обновить запись (текст/категория/приоритет/активность)
 * DELETE /api/admin/knowledge-base/[id] — удалить запись
 *
 * Auth: ADMIN | SUPER_ADMIN. Мутации сбрасывают RAG-кэш.
 */

import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { requireAnyRole } from "@/lib/role-guards";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { safeJsonBody, HttpError, handleRouteError } from "@/lib/http-helpers";
import { invalidateKbCache, KbCategory } from "@/lib/knowledge-base";

export const runtime = "nodejs";

const ADMIN_ROLES = ["ADMIN", "SUPER_ADMIN"] as const;
const KB_CATEGORIES: KbCategory[] = ["faq", "policy", "howto", "platform", "care"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(request);
    if (!user) throw new HttpError(401, "Не авторизован");
    const guard = await requireAnyRole(user.id, [...ADMIN_ROLES]);
    if (guard) {
      return new NextResponse(guard.body, { status: guard.status, headers: guard.headers });
    }

    const { id } = await params;
    if (!UUID.test(id)) throw new HttpError(400, "Некорректный идентификатор записи");

    const parsed = await safeJsonBody<Record<string, unknown>>(request);
    if (parsed.error || !parsed.data) {
      throw new HttpError(400, parsed.error ?? "Некорректное тело запроса");
    }
    const body = parsed.data;
    const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() };

    if (typeof body.title === "string") {
      const title = body.title.trim();
      if (title.length < 3 || title.length > 120) {
        throw new HttpError(400, "Заголовок должен быть 3..120 символов");
      }
      patch.title = title;
    }
    if (typeof body.content === "string") {
      const content = body.content.trim();
      if (content.length < 10 || content.length > 5000) {
        throw new HttpError(400, "Текст статьи должен быть 10..5000 символов");
      }
      patch.content = content;
    }
    if (typeof body.category === "string") {
      if (!KB_CATEGORIES.includes(body.category as KbCategory)) {
        throw new HttpError(400, `Категория должна быть одной из: ${KB_CATEGORIES.join(", ")}`);
      }
      patch.category = body.category;
    }
    if (typeof body.keywords === "string") {
      patch.keywords = body.keywords.trim().slice(0, 500);
    }
    if (Array.isArray(body.tags)) {
      patch.tags = body.tags
        .map((t) => String(t).trim().slice(0, 30))
        .filter((t) => t.length > 0)
        .slice(0, 10);
    }
    if (body.priority !== undefined) {
      const priority = Number(body.priority);
      if (!Number.isFinite(priority) || priority < 0 || priority > 10) {
        throw new HttpError(400, "Приоритет должен быть числом 0..10");
      }
      patch.priority = Math.round(priority);
    }
    if (body.isActive !== undefined) {
      patch.isActive = body.isActive === true;
    }

    const { data, error } = await supabaseAdmin
      .from("knowledge_base")
      .update(patch)
      .eq("id", id)
      .select("*")
      .single();

    if (error) throw new HttpError(503, `Не удалось обновить запись: ${error.message}`);
    if (!data) throw new HttpError(404, "Запись не найдена");

    invalidateKbCache();
    return NextResponse.json({ entry: data });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(request);
    if (!user) throw new HttpError(401, "Не авторизован");
    const guard = await requireAnyRole(user.id, [...ADMIN_ROLES]);
    if (guard) {
      return new NextResponse(guard.body, { status: guard.status, headers: guard.headers });
    }

    const { id } = await params;
    if (!UUID.test(id)) throw new HttpError(400, "Некорректный идентификатор записи");

    const { error } = await supabaseAdmin.from("knowledge_base").delete().eq("id", id);
    if (error) throw new HttpError(503, `Не удалось удалить запись: ${error.message}`);

    invalidateKbCache();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
