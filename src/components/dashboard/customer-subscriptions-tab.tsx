"use client";

/**
 * customer-subscriptions-tab.tsx — «Мои подписки на торты» (P0 из ревью
 * кабинетов: docs/domain/roles-cabinets-additions.md, блок CUSTOMER).
 *
 * Данные: реальный API /api/subscriptions (GET/PATCH/DELETE) → таблица
 * cake_subscriptions. Никаких MOCK: пустое состояние = CTA в каталог.
 *
 * Действия: пауза / возобновление (PATCH action=pause|resume),
 * отмена (DELETE). Отменённые подписки остаются в истории списка.
 */

import * as React from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  CalendarDays, Cake, Pause, Play, X, RefreshCw, TrendingUp,
  BadgePercent, MapPin,
} from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/finance";
import { SidebarStat, EmptyState, LoadingState } from "@/components/dashboard/_shared";
import { toast } from "sonner";

interface SubscriptionRow {
  id: string;
  schedule: string;
  discount_percent: number;
  servings: number;
  price_per_delivery: number;
  delivery_city: string | null;
  delivery_address: string | null;
  status: string;
  next_delivery_at: string;
  last_delivery_at: string | null;
  deliveries_count: number;
  total_spent: number;
  created_at: string;
  product?: { id: string; title: string; price: number; servings: number } | null;
  confectionerName?: string | null;
}

const SCHEDULE_LABELS: Record<string, string> = {
  weekly: "Каждую неделю",
  biweekly: "Раз в 2 недели",
  monthly: "Раз в месяц",
};

const STATUS_BADGES: Record<string, { label: string; className: string }> = {
  active: { label: "Активна", className: "bg-emerald-100 text-emerald-700" },
  paused: { label: "На паузе", className: "bg-amber-100 text-amber-700" },
  cancelled: { label: "Отменена", className: "bg-muted text-muted-foreground" },
  failed: { label: "Ошибка оплаты", className: "bg-rose-100 text-rose-700" },
};

export function CustomerSubscriptionsTab(): React.JSX.Element {
  const [subs, setSubs] = React.useState<SubscriptionRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const load = React.useCallback(async (): Promise<void> => {
    setError(null);
    try {
      const res = await fetch("/api/subscriptions", { cache: "no-store" });
      const json = (await res.json()) as { subscriptions?: SubscriptionRow[]; error?: string };
      if (!res.ok) throw new Error(json.error || "Не удалось загрузить подписки");
      setSubs(json.subscriptions || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
      setSubs([]);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const patch = async (id: string, action: "pause" | "resume"): Promise<void> => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/subscriptions?id=${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Не удалось изменить подписку");
      toast.success(action === "pause" ? "Подписка на паузе" : "Подписка возобновлена");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setBusyId(null);
    }
  };

  const cancel = async (id: string): Promise<void> => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/subscriptions?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Не удалось отменить подписку");
      toast.success("Подписка отменена");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setBusyId(null);
    }
  };

  if (subs === null && !error) return <LoadingState message="Загружаем подписки..." />;

  if (error) {
    return (
      <Card className="p-6 text-center border-border/60">
        <p className="text-sm text-muted-foreground mb-3">{error}</p>
        <Button variant="outline" onClick={() => void load()}>
          <RefreshCw className="h-4 w-4 mr-2" /> Повторить
        </Button>
      </Card>
    );
  }

  const active = subs!.filter((s) => s.status === "active");
  const monthlySpend = active.reduce((sum, s) => {
    const perMonth = s.schedule === "weekly" ? 4.3 : s.schedule === "biweekly" ? 2.15 : 1;
    return sum + s.price_per_delivery * perMonth;
  }, 0);
  const totalSpent = subs!.reduce((sum, s) => sum + (s.total_spent || 0), 0);
  const savedTotal = subs!.reduce((sum, s) => {
    const base = s.product?.price || s.price_per_delivery;
    const deliveries = s.deliveries_count || 0;
    return sum + Math.round(base * (s.discount_percent / 100)) * deliveries;
  }, 0);

  if (subs!.length === 0) {
    return (
      <EmptyState
        icon={Cake}
        title="Подписок пока нет"
        text="Подпишитесь на любимый торт: регулярные доставки со скидкой 15%, без повторного оформления заказа."
        action="Выбрать торт в каталоге"
        onAction={() => {
          window.location.href = "/catalog";
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <SidebarStat icon={Cake} label="Активных подписок" value={String(active.length)} color="text-emerald-600 bg-emerald-100" />
        <SidebarStat icon={CalendarDays} label="Траты в месяц (прогноз)" value={formatCurrency(Math.round(monthlySpend))} color="text-blue-600 bg-blue-100" />
        <SidebarStat icon={TrendingUp} label="Всего потрачено по подпискам" value={formatCurrency(totalSpent)} color="text-amber-600 bg-amber-100" />
        <SidebarStat icon={BadgePercent} label="Сэкономлено на скидке" value={formatCurrency(savedTotal)} color="text-purple-600 bg-purple-100" />
      </div>

      <div className="space-y-3">
        {subs!.map((sub) => {
          const badge = STATUS_BADGES[sub.status] || STATUS_BADGES.cancelled;
          const isActive = sub.status === "active";
          const isPaused = sub.status === "paused";
          return (
            <Card key={sub.id} className="p-4 border-border/60">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold truncate">
                      {sub.product?.title || "Индивидуальный торт"}
                    </h3>
                    <Badge variant="outline" className={`text-[10px] border-transparent ${badge.className}`}>
                      {badge.label}
                    </Badge>
                  </div>
                  <div className="text-sm text-muted-foreground mt-1">
                    {sub.confectionerName || "Кондитер"}
                    {" • "}
                    {sub.servings} порций
                    {" • "}
                    {SCHEDULE_LABELS[sub.schedule] || sub.schedule}
                  </div>
                  {(sub.delivery_city || sub.delivery_address) && (
                    <div className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                      <MapPin className="h-3 w-3" />
                      {[sub.delivery_city, sub.delivery_address].filter(Boolean).join(", ")}
                    </div>
                  )}
                </div>

                <div className="text-right shrink-0">
                  <div className="font-display font-bold">
                    {formatCurrency(sub.price_per_delivery)}
                    <span className="text-xs font-normal text-muted-foreground"> / доставка</span>
                  </div>
                  {sub.discount_percent > 0 && (
                    <div className="text-xs text-emerald-600">
                      скидка {sub.discount_percent}% от {formatCurrency(sub.product?.price || 0)}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-3 pt-3 border-t border-border/60">
                <div className="text-xs text-muted-foreground space-y-0.5">
                  {isActive && (
                    <div>
                      Следующая доставка: <span className="font-medium text-foreground">{formatDate(sub.next_delivery_at)}</span>
                    </div>
                  )}
                  <div>
                    Доставок: {sub.deliveries_count}
                    {sub.last_delivery_at && ` • последняя ${formatDate(sub.last_delivery_at)}`}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {(isActive || isPaused) && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === sub.id}
                      onClick={() => void patch(sub.id, isPaused ? "resume" : "pause")}
                    >
                      {isPaused ? <Play className="h-4 w-4 mr-1" /> : <Pause className="h-4 w-4 mr-1" />}
                      {isPaused ? "Возобновить" : "Пауза"}
                    </Button>
                  )}
                  {(isActive || isPaused) && (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button size="sm" variant="ghost" className="text-rose-600 hover:text-rose-700" disabled={busyId === sub.id}>
                          <X className="h-4 w-4 mr-1" /> Отменить
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Отменить подписку?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Регулярные доставки «{sub.product?.title || "торта"}» прекратятся.
                            Возобновить подписку будет нельзя — придётся оформить новую.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Оставить</AlertDialogCancel>
                          <AlertDialogAction
                            className="bg-rose-600 hover:bg-rose-700"
                            onClick={() => void cancel(sub.id)}
                          >
                            Отменить подписку
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
