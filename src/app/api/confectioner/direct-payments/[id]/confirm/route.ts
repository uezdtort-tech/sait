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

  // Действие кондитера фиксирует его заявление о получении денег.
  // Оно намеренно НЕ переводит платёж в escrow и не считается банковской сверкой.
  const now = new Date().toISOString();
  const { data: updated, error: updateError } = await supabaseAdmin
    .from("direct_payment_confirmations")
    .update({ status: "confirmed_by_confectioner", confirmed_at: now })
    .eq("id", id)
    .eq("confectioner_id", user.id)
    .eq("status", "awaiting_confectioner")
    .select("id")
    .maybeSingle();
  if (updateError || !updated) return NextResponse.json({ error: "Не удалось подтвердить получение оплаты" }, { status: 409 });

  const { error: paymentError } = await supabaseAdmin
    .from("payments")
    .update({
      status: "succeeded",
      metadata: {
        direct_method: "confectioner_confirmed",
        confirmation_source: "confectioner_statement",
        confirmed_at: now,
        bank_transaction_verified: false,
      },
    })
    .eq("id", record.payment_id)
    .eq("status", "pending");
  if (paymentError) {
    await supabaseAdmin.from("direct_payment_confirmations")
      .update({ status: "awaiting_confectioner", confirmed_at: null }).eq("id", id);
    return NextResponse.json({ error: "Не удалось обновить платёжную запись" }, { status: 503 });
  }

  const { error: orderError } = await supabaseAdmin
    .from("orders")
    .update({ payment_status: "succeeded" })
    .eq("id", record.order_id);
  if (orderError) return NextResponse.json({ error: "Оплата зафиксирована, но статус заказа требует сверки" }, { status: 503 });

  return NextResponse.json({
    ok: true,
    paymentStatus: "succeeded",
    confirmation: "confirmed_by_confectioner",
    bankTransactionVerified: false,
  });
}
