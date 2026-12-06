import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getUserFromRequest } from "@/lib/auth";
import { requireAnyRole } from "@/lib/role-guards";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Schema = z.object({
  platformEnabled: z.boolean(),
  directBankEnabled: z.boolean(),
  directOtherEnabled: z.boolean(),
}).strict();

export async function GET(request: NextRequest): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  if (!user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 });
  const guard = await requireAnyRole(user.id, ["ADMIN", "SUPER_ADMIN"]);
  if (guard) return new NextResponse(guard.body, { status: guard.status, headers: guard.headers });
  const { data, error } = await supabaseAdmin.from("marketplace_payment_controls").select("*").eq("id", 1).maybeSingle();
  if (error || !data) return NextResponse.json({ error: "Настройки оплаты недоступны" }, { status: 503 });
  return NextResponse.json({ platformEnabled: data.platform_enabled, directBankEnabled: data.direct_bank_enabled, directOtherEnabled: data.direct_other_enabled });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  if (!user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 });
  const guard = await requireAnyRole(user.id, ["ADMIN", "SUPER_ADMIN"]);
  if (guard) return new NextResponse(guard.body, { status: guard.status, headers: guard.headers });
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Некорректные переключатели оплаты" }, { status: 400 });
  const v = parsed.data;
  const { error } = await supabaseAdmin.from("marketplace_payment_controls").upsert({
    id: 1,
    platform_enabled: v.platformEnabled,
    direct_bank_enabled: v.directBankEnabled,
    direct_other_enabled: v.directOtherEnabled,
    updated_by: user.id,
    updated_at: new Date().toISOString(),
  }, { onConflict: "id" });
  if (error) return NextResponse.json({ error: "Не удалось сохранить настройки площадки" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
