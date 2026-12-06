import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Публичный список глобально разрешённых платёжных маршрутов.
// Персональные банковские реквизиты здесь не раскрываются.
export async function GET(): Promise<NextResponse> {
  const { data, error } = await supabaseAdmin
    .from("marketplace_payment_controls")
    .select("platform_enabled,direct_bank_enabled,direct_other_enabled")
    .eq("id", 1)
    .maybeSingle();

  if (error || !data) {
    return NextResponse.json({ error: "Способы оплаты временно недоступны" }, { status: 503 });
  }
  return NextResponse.json({
    methods: {
      platform: data.platform_enabled,
      bankTransfer: data.direct_bank_enabled,
      directOther: data.direct_other_enabled,
    },
  }, { headers: { "Cache-Control": "no-store" } });
}
