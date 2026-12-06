import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { requireAnyRole } from "@/lib/role-guards";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  if (!user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 });
  const guard = await requireAnyRole(user.id, ["CONFECTIONER"]);
  if (guard) return new NextResponse(guard.body, { status: guard.status, headers: guard.headers });

  const { id } = await context.params;
  const { data: record, error: lookupError } = await supabaseAdmin
    .from("direct_payment_confirmations")
    .select("id,order_id,payment_id,confectioner_id,status,amount")
    .eq("id", id)
    .maybeSingle();
  if (lookupError || !record) return NextResponse.json({ error: "Запись прямой оплаты не найдена" }, { status: 404 });
  if (record.confectioner_id !== user.id) return NextResponse.json({ error: "Нет доступа к этой оплате" }, { status: 403 });
  if (record.status !== "awaiting_confectioner") {
    return NextResponse.json({ error: "Эта оплата уже обработана" }, { status: 409 });
  }

  // RPC выполняет все переходы в одной транзакции и блокирует повторное подтверждение.
  const { data: result, error } = await supabaseAdmin.rpc("confirm_direct_payment", {
    p_confirmation_id: id,
    p_confectioner_id: user.id,
  });
  if (error) {
    console.error("[direct-payment/confirm] atomic confirmation failed:", error.message);
    return NextResponse.json({ error: "Не удалось подтвердить получение оплаты" }, { status: 503 });
  }
  if (!result?.ok) {
    const status = result?.reason === "forbidden" ? 403 : result?.reason === "not_found" ? 404 : 409;
    return NextResponse.json({ error: "Оплата уже обработана или недоступна", reason: result?.reason }, { status });
  }
  return NextResponse.json(result);
}
