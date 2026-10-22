/**
 * GET /api/confectioner/transactions — журнал баланса кондитера (миграция 0064).
 *
 * Возвращает последние операции (начисления/удержания/возвраты/корректировки)
 * с balanceAfter — источник истины по движению денег кондитера.
 * RLS (0039/0064) даёт кондитеру SELECT по своим строкам; здесь — service_role
 * с явной фильтрацией по владельцу (confectioners.userId).
 */

import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const JOURNAL_TYPES = [
  "escrow_release",
  "payout_reserve",
  "payout_reject_refund",
  "manual_adjustment",
  "escrow_release_compensation",
] as const;

interface JournalRow {
  id: string;
  type: string;
  amount: number;
  description: string | null;
  orderId: string | null;
  balanceAfter: number | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const user = await getUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Не авторизован" }, { status: 401 });
  }

  const url = new URL(req.url);
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? 50) || 50));

  // Кондитер по userId (orders.confectioner_id — auth-UUID, как в escrow-release)
  const { data: conf, error: confErr } = await supabaseAdmin
    .from("confectioners")
    .select("id, balance")
    .eq("userId", user.id)
    .maybeSingle() as { data: { id: string; balance: number | null } | null; error: { message: string } | null };

  if (confErr || !conf) {
    return NextResponse.json({ error: "Профиль кондитера не найден" }, { status: 404 });
  }

  const { data: txs, error: txErr } = await supabaseAdmin
    .from("confectioner_transactions")
    .select("id, type, amount, description, orderId, balanceAfter, metadata, createdAt")
    .eq("confectionerId", conf.id)
    .order("createdAt", { ascending: false })
    .limit(limit) as { data: JournalRow[] | null; error: { message: string } | null };

  if (txErr) {
    return NextResponse.json({ error: "Не удалось прочитать журнал" }, { status: 500 });
  }

  // Сверка на лету: sum(журнал) против текущего баланса (инвариант 0064)
  const { data: sumRows, error: sumErr } = await supabaseAdmin
    .from("confectioner_transactions")
    .select("amount")
    .eq("confectionerId", conf.id) as { data: { amount: number }[] | null; error: { message: string } | null };

  const ledgerSum = (sumRows ?? []).reduce((acc, r) => acc + Number(r.amount ?? 0), 0);
  const balance = Number(conf.balance ?? 0);

  return NextResponse.json({
    confectionerId: conf.id,
    balance,
    ledgerSum,
    // Дрейф возможен только по операциям до внедрения журнала (0064) или сбоям записи
    ledgerConsistent: ledgerSum === balance,
    types: JOURNAL_TYPES,
    transactions: txs ?? [],
  });
}
