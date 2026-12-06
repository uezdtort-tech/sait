/**
 * GET  /api/admin/knowledge-base — список всех записей базы знаний (вкл. неактивные)
 * POST /api/admin/knowledge-base — создать запись
 *
 * Auth: ADMIN | SUPER_ADMIN
 *
 * Безопасность:
 *   • role-guard на каждый запрос (requireAnyRole, fail-closed);
 *   • валидация тела (safeJsonBody): title 3..120, content 10..5000,
 *     category из белого списка, priority 0..10, tags ≤ 10 × ≤ 30 символов;
 *   • мутации сбрасывают RAG-кэш (invalidateKbCache), чтобы боты
 *     сразу видели изменения.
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

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(request);
    if (!user) throw new HttpError(401, "Не авторизован");
    const guard = await requireAnyRole(user.id, [...ADMIN_ROLES]);
    if (guard) {
      return new NextResponse(guard.body, { status: guard.status, headers: guard.headers });
    }

    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category");
    const includeInactive = searchParams.get("includeInactive") !== "false";

    let query = supabaseAdmin
      .from("knowledge_base")
      .select("*")
      .order("category", { ascending: true })
      .order("priority", { ascending: false });

    if (category && KB_CATEGORIES.includes(category as KbCategory)) {
      query = query.eq("category", category);
    }
    if (!includeInactive) {
      query = query.eq("isActive", true);
    }

    const { data, error } = await query;
    if (error) throw new HttpError(503, `База данных недоступна: ${error.message}`);

    return NextResponse.json({ entries: data ?? [] });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(request);
    if (!user) throw new HttpError(401, "Не авторизован");
    const guard = await requireAnyRole(user.id, [...ADMIN_ROLES]);
    if (guard) {
      return new NextResponse(guard.body, { status: guard.status, headers: guard.headers });
    }

    const parsed = await safeJsonBody<Record<string, unknown>>(request);
    if (parsed.error || !parsed.data) {
      throw new HttpError(400, parsed.error ?? "Некорректное тело запроса");
    }
    const body = parsed.data;

    const title = typeof body.title === "string" ? body.title.trim() : "";
    const content = typeof body.content === "string" ? body.content.trim() : "";
    const category = (typeof body.category === "string" ? body.category : "faq") as KbCategory;
    const keywords = typeof body.keywords === "string" ? body.keywords.trim().slice(0, 500) : "";
    const priority = Number(body.priority ?? 0);

    if (title.length < 3 || title.length > 120) {
      throw new HttpError(400, "Заголовок должен быть 3..120 символов");
    }
    if (content.length < 10 || content.length > 5000) {
      throw new HttpError(400, "Текст статьи должен быть 10..5000 символов");
    }
    if (!KB_CATEGORIES.includes(category)) {
      throw new HttpError(400, `Категория должна быть одной из: ${KB_CATEGORIES.join(", ")}`);
    }
    if (!Number.isFinite(priority) || priority < 0 || priority > 10) {
      throw new HttpError(400, "Приоритет должен быть числом 0..10");
    }

    const rawTags = Array.isArray(body.tags) ? body.tags : [];
    const tags = rawTags
      .map((t) => String(t).trim().slice(0, 30))
      .filter((t) => t.length > 0)
      .slice(0, 10);

    const { data, error } = await supabaseAdmin
      .from("knowledge_base")
      .insert({
        title,
        content,
        category,
        keywords,
        tags,
        priority: Math.round(priority),
        isActive: body.isActive === false ? false : true,
        source: "admin",
        createdBy: user.id,
      })
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        throw new HttpError(409, "Запись с таким заголовком уже существует");
      }
      throw new HttpError(503, `Не удалось создать запись: ${error.message}`);
    }

    invalidateKbCache();
    return NextResponse.json({ entry: data }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
