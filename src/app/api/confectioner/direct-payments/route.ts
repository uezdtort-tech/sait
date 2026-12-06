import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { requireAnyRole } from "@/lib/role-guards";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  if (!user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 });
  const guard = await requireAnyRole(user.id, ["CONFECTIONER"]);
  if (guard) return new NextResponse(guard.body, { status: guard.status, headers: guard.headers });

  const { data, error } = await supabaseAdmin
    .from("direct_payment_confirmations")
    .select("id,order_id,amount,currency,method,status,created_at,confirmed_at")
    .eq("confectioner_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) return NextResponse.json({ error: "Не удалось загрузить прямые оплаты" }, { status: 503 });
  return NextResponse.json({ payments: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}
