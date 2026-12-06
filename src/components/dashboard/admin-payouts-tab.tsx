"use client";

/**
 * Вкладка «Выплаты кондитерам» админ-панели — РЕАЛЬНЫЙ UI стейт-машины выплат
 * (замена мёртвого мока AdminFinanceTab из admin-extra-tabs.tsx).
 *
 * API: GET /api/admin/payouts (список с e-mail заявителя),
 *      PATCH /api/admin/payouts {payoutId, action: approve|reject|complete, rejectionReason}.
 *
 * Стейт-машина (pay3/pay3b): pending → approved (согласовано) → paid (фактическая
 * выплата, orders.payout_transferred_at) | rejected (резерв возвращается балансу).
 * Деньги двигают только ADMIN/SUPER_ADMIN; INSPECTOR — только чтение.
 */
import * as React from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { Banknote, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { csrfFetch, getSessionAuthHeaders } from "@/lib/api-client";
import { formatCurrency } from "@/lib/finance";

interface PayoutRow {
  id: string;
  user_id: string;
  userEmail: string;
  userName: string;
  amount: number;
  status: string;
  method: string | null;
  created_at: string;
  processed_at: string | null;
  rejection_reason: string | null;
  metadata: { orders?: string[]; source?: string } | null;
}

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  pending: { label: "Ожидает согласования", className: "bg-amber-500/15 text-amber-800 border-amber-500/40" },
  approved: { label: "Согласована", className: "bg-blue-500/15 text-blue-800 border-blue-500/40" },
  paid: { label: "Выплачена", className: "bg-emerald-500/15 text-emerald-800 border-emerald-500/40" },
  rejected: { label: "Отклонена", className: "bg-red-500/15 text-red-800 border-red-500/40" },
};

const METHOD_LABELS: Record<string, string> = {
  card: "Карта",
  sbp: "СБП",
  bank_account: "Банковский счёт",
  invoice: "Счёт",
};

export function AdminPayoutsTab(): React.JSX.Element {
  const [loading, setLoading] = React.useState(true);
  const [actingId, setActingId] = React.useState<string | null>(null);
  const [rejectingId, setRejectingId] = React.useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = React.useState("");
  const [payouts, setPayouts] = React.useState<PayoutRow[]>([]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getSessionAuthHeaders();
      const res = await csrfFetch("/api/admin/payouts", { headers });
      if (res.ok) {
        const data = (await res.json()) as { payouts: PayoutRow[] };
        setPayouts(data.payouts ?? []);
      } else {
        toast.error("Не удалось загрузить выплаты");
      }
    } catch {
      toast.error("Ошибка сети");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  async function act(payoutId: string, action: "approve" | "reject" | "complete", rejectionReason?: string) {
    if (actingId) return;
    setActingId(payoutId);
    try {
      const headers = await getSessionAuthHeaders();
      const res = await csrfFetch("/api/admin/payouts", {
        method: "PATCH",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ payoutId, action, rejectionReason }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (res.ok) {
        toast.success(
          action === "approve"
            ? "Заявка согласована"
            : action === "complete"
              ? "Выплата отмечена как выполненная"
              : "Заявка отклонена, резерв возвращён"
        );
        setRejectingId(null);
        setRejectionReason("");
        await load();
      } else {
        toast.error(`Не удалось выполнить действие (${res.status})`, { description: data?.error });
      }
    } catch {
      toast.error("Ошибка сети — попробуйте ещё раз");
    } finally {
      setActingId(null);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4 p-1">
        <Skeleton className="h-6 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4 p-1">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Banknote className="h-5 w-5 text-primary" aria-hidden="true" />
          <h1 className="font-display text-xl font-bold">Выплаты кондитерам</h1>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()}>
          <RefreshCw className="h-4 w-4 mr-1" /> Обновить
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Стейт-машина: ожидает согласования → согласована → выплачена (отметка фактического
        перевода) / отклонена (резерв возвращается балансу кондитера). Денежные переходы
        защищены CAS — двойное выполнение даёт 409.
      </p>

      {payouts.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-muted-foreground">
            Заявок на выплату пока нет. Кондитеры создают их во вкладке «Платежи» своего кабинета.
          </p>
        </Card>
      ) : (
        <div className="space-y-2 max-h-[36rem] overflow-y-auto">
          {payouts.map((p) => {
            const badge = STATUS_BADGE[p.status] ?? {
              label: p.status,
              className: "bg-muted text-muted-foreground border-border",
            };
            const orderCount = Array.isArray(p.metadata?.orders) ? p.metadata!.orders!.length : null;
            return (
              <Card key={p.id} className="p-3 sm:p-4 space-y-2">
                <div className="flex flex-wrap items-center gap-2 justify-between">
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <span className="font-medium text-sm">{p.userEmail}</span>
                    <Badge variant="outline" className={`text-xs ${badge.className}`}>
                      {badge.label}
                    </Badge>
                  </div>
                  <span className="font-semibold tnum shrink-0">{formatCurrency(Number(p.amount))}</span>
                </div>
                <div className="text-xs text-muted-foreground flex flex-wrap gap-x-3">
                  <span>
                    Метод: {METHOD_LABELS[p.method ?? ""] ?? p.method ?? "—"}
                  </span>
                  <span>Создана: {new Date(p.created_at).toLocaleString("ru-RU")}</span>
                  {orderCount !== null && <span>Заказов в составе: {orderCount}</span>}
                </div>
                {p.rejection_reason && (
                  <p className="text-xs text-red-700">Причина отказа: {p.rejection_reason}</p>
                )}
                <Separator />
                <div className="flex flex-wrap gap-2">
                  {p.status === "pending" && (
                    <>
                      <Button
                        size="sm"
                        onClick={() => act(p.id, "approve")}
                        disabled={actingId === p.id}
                      >
                        {actingId === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                        Согласовать
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setRejectingId(rejectingId === p.id ? null : p.id)}
                        disabled={actingId === p.id}
                      >
                        Отклонить
                      </Button>
                    </>
                  )}
                  {p.status === "approved" && (
                    <Button
                      size="sm"
                      onClick={() => act(p.id, "complete")}
                      disabled={actingId === p.id}
                    >
                      {actingId === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      Отметить выплаченной
                    </Button>
                  )}
                </div>
                {rejectingId === p.id && p.status === "pending" && (
                  <div className="space-y-2">
                    <textarea
                      value={rejectionReason}
                      onChange={(e) => setRejectionReason(e.target.value)}
                      placeholder="Причина отклонения (обязательно, до 500 символов)"
                      className="w-full min-h-[60px] rounded-md border border-input bg-background px-3 py-2 text-sm"
                      maxLength={500}
                    />
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={!rejectionReason.trim() || actingId === p.id}
                      onClick={() => act(p.id, "reject", rejectionReason.trim())}
                    >
                      {actingId === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      Отклонить с причиной
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
