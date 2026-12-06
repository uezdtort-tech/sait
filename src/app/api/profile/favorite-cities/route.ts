/**
 * GET    /api/profile/favorite-cities — список избранных локаций покупателя
 * POST   /api/profile/favorite-cities — добавить локацию { cityId } или { cityName }
 * DELETE /api/profile/favorite-cities?id={uuid} — удалить локацию
 *
 * Schema: public.user_favorite_cities (0095) — RLS: владелец видит/создаёт/
 * удаляет только свои строки. Уникальность (userId, cityId): повторное
 * добавление одного города — 200 (idempotent), а не 500.
 *
 * POST принимает cityId (справочник 0090) ИЛИ cityName (совместимость с
 * клиентом, у которого только имя): имя разрешается через /api/cities/search.
 *
 * Ответ GET: { favorites: [{ id, city: { id, name, slug, region, latitude, longitude } }] }
 */
import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";

interface FavoriteRow {
  id: string;
  cityId: string;
  city: {
    id: string;
    name: string;
    slug: string;
    region: string | null;
    latitude: number | null;
    longitude: number | null;
    isMajor: boolean | null;
  } | null;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Не авторизован" }, { status: 401 });
  }

  try {
    // NB: имена колонок БЕЗ кавычек — pgrst-шим резолвит их через
    // introspection (toLowerCase); кавычки в select он не снимает.
    const { data, error } = await supabaseAdmin
      .from("user_favorite_cities")
      .select(`id,cityId,city:cities(id,name,slug,region,latitude,longitude,isMajor)`)
      .eq("userId", user.id)
      .order("createdAt", { ascending: true });

    if (error) {
      console.error("[profile/favorite-cities] select error:", error.message);
      return NextResponse.json({ error: "Не удалось загрузить избранные локации" }, { status: 500 });
    }

    const favorites = ((data as unknown as FavoriteRow[]) ?? []).filter((r) => r.city);
    return NextResponse.json({ favorites });
  } catch (error: unknown) {
    console.error("[profile/favorite-cities] GET exception:", (error as Error).message);
    return NextResponse.json({ error: "Внутренняя ошибка" }, { status: 500 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Не авторизован" }, { status: 401 });
  }

  try {
    const body = (await request.json().catch(() => null)) as {
      cityId?: unknown;
      cityName?: unknown;
    } | null;

    let cityId = typeof body?.cityId === "string" ? body.cityId.trim() : "";

    // Совместимость: cityName → разрешаем через справочник cities
    if (!cityId) {
      const cityName =
        typeof body?.cityName === "string" ? body.cityName.trim().slice(0, 100) : "";
      if (!cityName) {
        return NextResponse.json({ error: "Укажите cityId или cityName" }, { status: 400 });
      }
      const { data: cityRow } = await supabaseAdmin
        .from("cities")
        .select("id")
        .ilike("name", cityName)
        .limit(1)
        .maybeSingle();
      if (!cityRow) {
        return NextResponse.json({ error: "Город не найден в справочнике" }, { status: 404 });
      }
      cityId = cityRow.id;
    } else if (cityId.length > 100) {
      return NextResponse.json({ error: "cityId слишком длинный" }, { status: 400 });
    }

    // Город существует и активен?
    const { data: cityExists } = await supabaseAdmin
      .from("cities")
      .select("id, name")
      .eq("id", cityId)
      .eq("isActive", true)
      .maybeSingle();
    if (!cityExists) {
      return NextResponse.json({ error: "Город не найден в справочнике" }, { status: 404 });
    }

    // Идемпотентное добавление: уникальный (userId, cityId) — повтор → 200 ok
    const { data: existing } = await supabaseAdmin
      .from("user_favorite_cities")
      .select("id")
      .eq("userId", user.id)
      .eq("cityId", cityId)
      .maybeSingle();
    if (existing) {
      return NextResponse.json({ ok: true, id: existing.id, duplicate: true });
    }

    const { data, error } = await supabaseAdmin
      .from("user_favorite_cities")
      .insert({ userId: user.id, cityId })
      .select("id")
      .single();

    if (error) {
      // гонка двух параллельных POST: unique violation → считаем успехом
      if (error.code === "23505") {
        return NextResponse.json({ ok: true, duplicate: true });
      }
      console.error("[profile/favorite-cities] insert error:", error.message);
      return NextResponse.json({ error: "Не удалось добавить локацию" }, { status: 500 });
    }

    return NextResponse.json({ ok: true, id: data.id, duplicate: false });
  } catch (error: unknown) {
    console.error("[profile/favorite-cities] POST exception:", (error as Error).message);
    return NextResponse.json({ error: "Внутренняя ошибка" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Не авторизован" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const favoriteId = searchParams.get("id");
    const cityId = searchParams.get("cityId");
    if (!favoriteId && !cityId) {
      return NextResponse.json({ error: "Не указан id записи или cityId" }, { status: 400 });
    }

    // Только свои строки (.eq("userId", user.id)) — перебор чужих id бесполезен
    let query = supabaseAdmin.from("user_favorite_cities").delete();
    if (favoriteId) {
      query = query.eq("id", favoriteId);
    } else if (cityId) {
      query = query.eq("cityId", cityId);
    }
    const { error } = await query.eq("userId", user.id);

    if (error) {
      console.error("[profile/favorite-cities] delete error:", error.message);
      return NextResponse.json({ error: "Не удалось удалить локацию" }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error("[profile/favorite-cities] DELETE exception:", (error as Error).message);
    return NextResponse.json({ error: "Внутренняя ошибка" }, { status: 500 });
  }
}
