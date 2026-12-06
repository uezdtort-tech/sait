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
  bankRecipient: z.string().trim().max(160).optional().nullable(),
  bankName: z.string().trim().max(160).optional().nullable(),
  bankAccount: z.string().trim().regex(/^\d{20,34}$/).or(z.literal("")).optional().nullable(),
  bankBik: z.string().trim().regex(/^\d{9}$/).or(z.literal("")).optional().nullable(),
  bankInn: z.string().trim().regex(/^\d{10,12}$/).or(z.literal("")).optional().nullable(),
  paymentInstructions: z.string().trim().max(1500).optional().nullable(),
}).strict();

export async function GET(request: NextRequest): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  if (!user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 });
  const guard = await requireAnyRole(user.id, ["CONFECTIONER"]);
  if (guard) return new NextResponse(guard.body, { status: guard.status, headers: guard.headers });

  const [{ data, error }, { data: controls }] = await Promise.all([
    supabaseAdmin.from("confectioner_payment_preferences").select("*").eq("user_id", user.id).maybeSingle(),
    supabaseAdmin.from("marketplace_payment_controls").select("*").eq("id", 1).maybeSingle(),
  ]);
  if (error || !controls) return NextResponse.json({ error: "Настройки оплаты недоступны" }, { status: 503 });
  return NextResponse.json({
    preferences: data ?? {
      platform_enabled: true, direct_bank_enabled: false, direct_other_enabled: false,
      bank_recipient: null, bank_name: null, bank_account: null, bank_bik: null, bank_inn: null,
      payment_instructions: null,
    },
    controls: {
      platform: controls.platform_enabled,
      bankTransfer: controls.direct_bank_enabled,
      directOther: controls.direct_other_enabled,
    },
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  if (!user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 });
  const guard = await requireAnyRole(user.id, ["CONFECTIONER"]);
  if (guard) return new NextResponse(guard.body, { status: guard.status, headers: guard.headers });

  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Проверьте банковские реквизиты и настройки" }, { status: 400 });
  const v = parsed.data;
  if (v.directBankEnabled && (!v.bankRecipient || !v.bankName || !v.bankAccount || !v.bankBik || !v.bankInn)) {
    return NextResponse.json({ error: "Для банковского перевода заполните получателя, банк, счёт, БИК и ИНН" }, { status: 422 });
  }

  const { data: controls, error: controlsError } = await supabaseAdmin
    .from("marketplace_payment_controls").select("*").eq("id", 1).maybeSingle();
  if (controlsError || !controls) return NextResponse.json({ error: "Настройки площадки недоступны" }, { status: 503 });

  const { error } = await supabaseAdmin.from("confectioner_payment_preferences").upsert({
    user_id: user.id,
    platform_enabled: v.platformEnabled && controls.platform_enabled,
    direct_bank_enabled: v.directBankEnabled && controls.direct_bank_enabled,
    direct_other_enabled: v.directOtherEnabled && controls.direct_other_enabled,
    bank_recipient: v.bankRecipient ?? null,
    bank_name: v.bankName ?? null,
    bank_account: v.bankAccount ?? null,
    bank_bik: v.bankBik ?? null,
    bank_inn: v.bankInn ?? null,
    payment_instructions: v.paymentInstructions ?? null,
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id" });
  if (error) return NextResponse.json({ error: "Не удалось сохранить настройки оплаты" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
