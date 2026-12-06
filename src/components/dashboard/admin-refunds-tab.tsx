"use client";

/**
 * Вкладка «Возвраты» админ-панели — реальный UI двухступенчатой модели возвратов.
 *
 * Покупатель создаёт заявку (refunds.status='requested'); админ ИСПОЛНЯЕТ возврат
 * через POST /api/payment/refund {paymentId, amount, reason} — резерв остатка
 * RPC reserve_refund, вызов провайдера (YooKassa refund API), финальный статус
 * ставит только webhook refund.succeeded.
 *
 * Деньги двигают только ADMIN/SUPER_ADMIN (REFUND_EXECUTOR_ROLES).
 */
import * as React from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { RotateCcw, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { csrfFetch, getSessionAuthHeaders } from "@/lib/api-client";
import { formatCurrency } from "@/lib/finance";

interface RefundRow {
  id: string;
  payment_id: string;
  order_id: string;
  orderNumber?: string | null;
  orderTotal?: number | null;
  amount: number;
  reason: string | null;
  status: string;
  rejection_reason: string | null;
  created_at: string;
}

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  requested: { label: "Заявка покупателя", className: "bg-amber-500/15 text-amber-800 border-amber-500/40" },
  approved: { label: "Согласована", className: "bg-blue-500/15 text-blue-800 border-blue-500/40" },
  processing: { label: "Исполняется", className: "bg-purple-500/15 text-purple-800 border-purple-500/40" },
  completed: { label: "Возвращено", className: "bg-emerald-500/15 text-emerald-800 border-emerald-500/40" },
  processed: { label: "Возвращено", className: "bg-emerald-500/15 text-emerald-800 border-emerald-500/40" },
  rejected: { label: "Отклонена", className: "bg-red-500/15 text-red-800 border-red-500/40" },
};

export function AdminRefundsTab(): React.JSX.Element {
  const [loading, setLoading] = React.useState(true);
  const [executingId, setExecutingId] = React.useState<string | null>(null);
  const [refunds, setRefunds] = React.useState<RefundRow[]>([]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getSessionAuthHeaders();
      const res = await csrfFetch("/api/payment/refund", { headers });
      if (res.ok) {
        const data = (await res.json()) as { refunds: RefundRow[] };
        setRefunds(data.refunds ?? []);
      } else {
        toast.error("Не удалось загрузить возвраты");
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

  async function execute(r: RefundRow) {
    if (executingId) return;
    setExecutingId(r.id);
    try {
      const headers = await getSessionAuthHeaders();
      const res = await csrfFetch("/api/payment/refund", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentId: r.payment_id,
          amount: Number(r.amount),
          reason: r.reason || "Возврат по заявке покупателя",
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { error?: string; message?: string }
        | null;
      if (res.ok) {
        toast.success(data?.message || "Возврат отправлен провайдеру — финальный статус придёт webhook'ом");
        await load();
      } else {
        toast.error(`Не удалось исполнить возврат (${res.status})`, { description: data?.error });
      }
    } catch {
      toast.error("Ошибка сети — попробуйте ещё раз");
    } finally {
      setExecutingId(null);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4 p-1">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4 p-1">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <RotateCcw className="h-5 w-5 text-primary" aria-hidden="true" />
          <h1 className="font-display text-xl font-bold">Возвраты</h1>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()}>
          <RefreshCw className="h-4 w-4 mr-1" /> Обновить
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Двухступенчатая модель: покупатель подаёт заявку (деньги не двигаются), администратор
        исполняет возврат — резерв остатка атомарен, провайдер подтверждает через webhook.
        Финальный статус «Возвращено» ставит только подтверждение провайдера.
      </p>

      {refunds.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-muted-foreground">Заявок на возврат пока нет.</p>
        </Card>
      ) : (
        <div className="space-y-2 max-h-[36rem] overflow-y-auto">
          {refunds.map((r) => {
            const badge = STATUS_BADGE[r.status] ?? {
              label: r.status,
              className: "bg-muted text-muted-foreground border-border",
            };
            return (
              <Card key={r.id} className="p-3 sm:p-4 space-y-2">
                <div className="flex flex-wrap items-center gap-2 justify-between">
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <span className="font-medium text-sm">{r.orderNumber || "заказ"}</span>
                    <Badge variant="outline" className={`text-xs ${badge.className}`}>
                      {badge.label}
                    </Badge>
                  </div>
                  <span className="font-semibold tnum shrink-0">{formatCurrency(Number(r.amount))}</span>
                </div>
                <div className="text-xs text-muted-foreground flex flex-wrap gap-x-3">
                  <span>Создана: {new Date(r.created_at).toLocaleString("ru-RU")}</span>
                  {r.orderTotal != null && (
                    <span>
                      Сумма заказа: <span className="tnum">{formatCurrency(Number(r.orderTotal))}</span>
                    </span>
                  )}
                </div>
                {r.reason && <p className="text-xs">Причина: {r.reason}</p>}
                {r.rejection_reason && <p className="text-xs text-red-700">Отказ: {r.rejection_reason}</p>}
                {r.status === "requested" && (
                  <Button size="sm" onClick={() => execute(r)} disabled={executingId === r.id}>
                    {executingId === r.id ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}
                    {executingId === r.id ? "Исполняем…" : "Исполнить возврат"}
                  </Button>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
