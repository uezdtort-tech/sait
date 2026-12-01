/**
 * GET   /api/confectioner/recipe-acceptances — рецепты, которые кондитер
 *       подтвердил готовность испечь (витрина «Рецепты к производству»).
 * PATCH /api/confectioner/recipe-acceptances?id=... — пауза / возобновление /
 *       снятие с производства (action: pause | resume | remove).
 *
 * Auth: CONFECTIONER
 *
 * Таблица: recipe_acceptances (канон с миграции 0092; до неё роут молча
 * уходил в fallback против таблицы старой формы — schema drift).
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/auth";
import { requireRole } from "@/lib/role-guards";
import { safeJsonBody, HttpError, handleRouteError, readEnumField } from "@/lib/http-helpers";

export const runtime = "nodejs";

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: "Не авторизован" }, { status: 401 });
    }

    // Проверка роли — только CONFECTIONER
    const guard = await requireRole(user.id, "CONFECTIONER");
    if (guard) {
      return new NextResponse(guard.body, {
        status: guard.status,
        headers: guard.headers,
      });
    }

    try {
      // Join рецепта — нужны название, обложка и порции для карточки витрины
      const { data: acceptances, error } = await supabaseAdmin
        .from("recipe_acceptances")
        .select(
          `id, recipe_id, price_from, price_to, prep_days, delivery,
           self_pickup, notes, status, created_at,
           recipe:recipes(id, title, image_url, servings, difficulty)`
        )
        .eq("confectioner_id", user.id)
        .neq("status", "removed")
        .order("created_at", { ascending: false });

      if (error) {
        console.warn("[confectioner/recipe-acceptances] query error:", error.message);
        return NextResponse.json({ acceptances: [], total: 0 });
      }

      return NextResponse.json({
        acceptances: acceptances || [],
        total: (acceptances || []).length,
      });
    } catch (e: unknown) {
      console.warn("[confectioner/recipe-acceptances] failed:", e instanceof Error ? e.message : e);
      return NextResponse.json({ acceptances: [], total: 0 });
    }
  } catch (error: unknown) {
    console.error(
      "GET /api/confectioner/recipe-acceptances error:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { error: "Внутренняя ошибка", detail: error instanceof Error ? error.message : undefined },
      { status: 500 }
    );
  }
}

/**
 * PATCH — управление статусом принятого рецепта.
 * pause  → Витрина рецепта помечает «принят, но на паузе»
 * resume → Снова активен
 * remove → Снят с производства (не отображается в кабинете)
 */
export async function PATCH(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(request);
    if (!user) throw new HttpError(401, "Не авторизован");

    const guard = await requireRole(user.id, "CONFECTIONER");
    if (guard) {
      return new NextResponse(guard.body, { status: guard.status, headers: guard.headers });
    }

    const { searchParams } = new URL(request.url);
    const accId = searchParams.get("id");
    if (!accId) throw new HttpError(400, "Укажите id");

    const { data: body, error: parseErr } = await safeJsonBody<{ action?: string }>(request);
    if (parseErr) throw new HttpError(400, parseErr);
    if (!body) throw new HttpError(400, "Тело запроса обязательно");

    const actionResult = readEnumField(body, "action", ["pause", "resume", "remove"], {
      required: true,
    });
    if (actionResult.error || !actionResult.value) {
      throw new HttpError(
        422,
        actionResult.error || "action должен быть одним из: pause, resume, remove"
      );
    }
    const action = actionResult.value;
    const status = action === "pause" ? "paused" : action === "resume" ? "active" : "removed";

    // Ownership check: .eq("confectioner_id", user.id) — чужую запись не изменить
    const { data: updated, error } = await supabaseAdmin
      .from("recipe_acceptances")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", accId)
      .eq("confectioner_id", user.id)
      .select("id, status")
      .single();

    if (error || !updated) {
      // 0 строк = запись чужая или не существует — не раскрываем, что именно
      throw new HttpError(404, "Принятый рецепт не найден");
    }

    return NextResponse.json({ success: true, acceptance: updated });
  } catch (error) {
    return handleRouteError(error);
  }
}
