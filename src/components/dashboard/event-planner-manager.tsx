"use client";

/**
 * EventPlannerManager (Gate 19, Часть II §10) — упрощённый планировщик
 * комплексного мероприятия в кабинете покупателя.
 *
 * Реальный backend: /api/event-plans (создание/список), /api/event-plans/[id]
 * (PATCH/DELETE), .../items (добавление), .../items/[itemId] (статусы/удаление).
 * Компоненты плана имеют независимые статусы — частично подтверждённое
 * мероприятие отображается честно. Никаких mock-данных.
 */
import React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import {
  CalendarDays, Plus, Trash2, PartyPopper, CheckCircle2, Clock, XCircle,
} from "lucide-react";
import { formatCurrency, kopToRub } from "@/lib/finance";

interface PlanItem {
  id: string;
  item_type: string;
  title: string;
  price_coplan: number;
  status: string;
  notes?: string | null;
}

interface Plan {
  id: string;
  title: string;
  event_type: string | null;
  event_date: string | null;
  city: string | null;
  guests_count: number | null;
  budget_coplan: number;
  status: string;
  items?: PlanItem[];
  totals?: {
    itemsTotalCoplan: number;
    confirmedTotalCoplan: number;
    confirmedCount: number;
    activeCount: number;
  };
}

const ITEM_STATUS_META: Record<string, { label: string; cls: string; icon: React.ElementType }> = {
  draft: { label: "черновик", cls: "text-muted-foreground border-border", icon: Clock },
  requested: { label: "заявка отправлена", cls: "text-amber-700 border-amber-300 bg-amber-50", icon: Clock },
  confirmed: { label: "подтверждено", cls: "text-emerald-700 border-emerald-300 bg-emerald-50", icon: CheckCircle2 },
  declined: { label: "отказ поставщика", cls: "text-rose-700 border-rose-300 bg-rose-50", icon: XCircle },
  cancelled: { label: "отменено", cls: "text-muted-foreground border-border line-through", icon: XCircle },
};

const ITEM_TYPE_LABELS: Record<string, string> = {
  service: "Услуга",
  venue: "Площадка",
  product: "Товар",
  inquiry: "Заявка",
  custom: "Другое",
};

export function EventPlannerManager(): React.JSX.Element {
  const [plans, setPlans] = React.useState<Plan[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [creating, setCreating] = React.useState(false);
  const [showForm, setShowForm] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [eventDate, setEventDate] = React.useState("");
  const [city, setCity] = React.useState("");
  const [guests, setGuests] = React.useState("");
  const [budget, setBudget] = React.useState("");
  const [itemForms, setItemForms] = React.useState<Record<string, { title: string; price: string; type: string }>>({});

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/event-plans");
      const data = (await res.json()) as { plans?: Plan[]; error?: string };
      if (!res.ok) throw new Error(data.error || "Ошибка загрузки");
      setPlans(data.plans || []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Не удалось загрузить планы");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const createPlan = async () => {
    if (!title.trim()) {
      toast.error("Укажите название мероприятия");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/event-plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          eventDate: eventDate || undefined,
          city: city.trim() || undefined,
          guestsCount: guests ? Number(guests) : undefined,
          budget: budget ? Number(budget) : undefined,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Ошибка создания");
      toast.success("План создан");
      setShowForm(false);
      setTitle("");
      setEventDate("");
      setCity("");
      setGuests("");
      setBudget("");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Не удалось создать план");
    } finally {
      setCreating(false);
    }
  };

  const deletePlan = async (planId: string) => {
    try {
      const res = await fetch(`/api/event-plans/${planId}`, { method: "DELETE" });
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        throw new Error(d.error || "Ошибка удаления");
      }
      toast.success("План удалён");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Не удалось удалить план");
    }
  };

  const addItem = async (planId: string) => {
    const form = itemForms[planId];
    if (!form?.title.trim()) {
      toast.error("Укажите название компонента");
      return;
    }
    try {
      const res = await fetch(`/api/event-plans/${planId}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemType: form.type || "custom",
          title: form.title.trim(),
          price: form.price ? Number(form.price) : 0,
        }),
      });
      const d = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(d.error || "Ошибка добавления");
      toast.success("Компонент добавлен");
      setItemForms((p) => ({ ...p, [planId]: { title: "", price: "", type: "service" } }));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Не удалось добавить компонент");
    }
  };

  const setItemStatus = async (planId: string, itemId: string, status: string) => {
    try {
      const res = await fetch(`/api/event-plans/${planId}/items/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const d = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(d.error || "Ошибка смены статуса");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Не удалось изменить статус");
    }
  };

  const removeItem = async (planId: string, itemId: string) => {
    try {
      const res = await fetch(`/api/event-plans/${planId}/items/${itemId}`, { method: "DELETE" });
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        throw new Error(d.error || "Ошибка удаления");
      }
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Не удалось удалить компонент");
    }
  };

  if (loading) {
    return <div className="text-sm text-muted-foreground py-8 text-center">Загрузка планов…</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-semibold text-lg flex items-center gap-2">
            <PartyPopper className="h-5 w-5 text-rose-500" /> План праздника
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Соберите праздник из нескольких компонентов — у каждого поставщика свой статус подтверждения.
          </p>
        </div>
        <Button size="sm" onClick={() => setShowForm((v) => !v)}>
          <Plus className="h-4 w-4 mr-1" /> Новый план
        </Button>
      </div>

      {showForm && (
        <Card className="p-4 border-border/60 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Input placeholder="Название (например «Юбилей мамы»)" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
            <Input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} aria-label="Дата мероприятия" />
            <Input placeholder="Город" value={city} onChange={(e) => setCity(e.target.value)} maxLength={120} />
            <div className="grid grid-cols-2 gap-3">
              <Input type="number" min={1} placeholder="Гостей" value={guests} onChange={(e) => setGuests(e.target.value)} aria-label="Количество гостей" />
              <Input type="number" min={0} placeholder="Бюджет, ₽" value={budget} onChange={(e) => setBudget(e.target.value)} aria-label="Бюджет в рублях" />
            </div>
          </div>
          <Button size="sm" onClick={createPlan} disabled={creating}>
            {creating ? "Создаём…" : "Создать план"}
          </Button>
        </Card>
      )}

      {plans.length === 0 ? (
        <Card className="p-8 text-center border-border/60">
          <CalendarDays className="h-10 w-10 mx-auto mb-3 text-muted-foreground" />
          <h3 className="font-semibold mb-1">Планов пока нет</h3>
          <p className="text-sm text-muted-foreground">
            Создайте план — добавьте торт, площадку, флористику и программу одним списком.
          </p>
        </Card>
      ) : (
        plans.map((plan) => {
          const totals = plan.totals ?? { itemsTotalCoplan: 0, confirmedTotalCoplan: 0, confirmedCount: 0, activeCount: 0 };
          const budget = plan.budget_coplan || 0;
          const overBudget = budget > 0 && totals.itemsTotalCoplan > budget;
          const form = itemForms[plan.id] ?? { title: "", price: "", type: "service" };
          return (
            <Card key={plan.id} className="p-4 border-border/60">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 mb-3">
                <div>
                  <h3 className="font-semibold">{plan.title}</h3>
                  <div className="text-xs text-muted-foreground mt-0.5 flex flex-wrap gap-x-3">
                    {plan.event_date && <span>{plan.event_date}</span>}
                    {plan.city && <span>{plan.city}</span>}
                    {plan.guests_count ? <span>{plan.guests_count} гостей</span> : null}
                    <span>Подтверждено: {totals.confirmedCount}</span>
                  </div>
                </div>
                <Button size="icon" variant="ghost" onClick={() => deletePlan(plan.id)} aria-label={`Удалить план ${plan.title}`}>
                  <Trash2 className="h-4 w-4 text-muted-foreground" />
                </Button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs mb-3">
                <div className="p-2 rounded bg-muted/50">
                  <div className="text-muted-foreground">Все компоненты</div>
                  {/* Gate 20 A2: API отдаёт копейки (*_coplan), formatCurrency ждёт рубли */}
                  <div className="font-semibold">{formatCurrency(kopToRub(totals.itemsTotalCoplan))}</div>
                </div>
                <div className="p-2 rounded bg-muted/50">
                  <div className="text-muted-foreground">Подтверждено</div>
                  <div className="font-semibold text-emerald-700">{formatCurrency(kopToRub(totals.confirmedTotalCoplan))}</div>
                </div>
                <div className="p-2 rounded bg-muted/50">
                  <div className="text-muted-foreground">Бюджет</div>
                  <div className={`font-semibold ${overBudget ? "text-rose-700" : ""}`}>
                    {budget > 0 ? formatCurrency(kopToRub(budget)) : "—"}
                    {overBudget && " (превышен)"}
                  </div>
                </div>
              </div>

              {plan.items && plan.items.length > 0 && (
                <div className="space-y-1.5 mb-3">
                  {plan.items.map((it) => {
                    const meta = ITEM_STATUS_META[it.status] ?? ITEM_STATUS_META.draft;
                    const StatusIcon = meta.icon;
                    return (
                      <div key={it.id} className="flex items-center gap-2 p-2 border border-border rounded text-sm">
                        <StatusIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <div className="flex-1 min-w-0">
                          <div className="font-medium truncate">{it.title}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {ITEM_TYPE_LABELS[it.item_type] ?? it.item_type} • {formatCurrency(kopToRub(it.price_coplan))}
                          </div>
                        </div>
                        <Badge variant="outline" className={`text-[10px] ${meta.cls}`}>
                          {meta.label}
                        </Badge>
                        {it.status !== "cancelled" && it.status !== "confirmed" && (
                          <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => setItemStatus(plan.id, it.id, "confirmed")}>
                            Подтвердить
                          </Button>
                        )}
                        {it.status === "declined" && (
                          <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => setItemStatus(plan.id, it.id, "requested")}>
                            Повторить заявку
                          </Button>
                        )}
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => removeItem(plan.id, it.id)} aria-label={`Убрать ${it.title}`}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                  value={form.type}
                  onChange={(e) => setItemForms((p) => ({ ...p, [plan.id]: { ...form, type: e.target.value } }))}
                  aria-label="Тип компонента"
                >
                  <option value="service">Услуга</option>
                  <option value="venue">Площадка</option>
                  <option value="product">Товар</option>
                  <option value="inquiry">Заявка</option>
                  <option value="custom">Другое</option>
                </select>
                <Input
                  className="flex-1"
                  placeholder="Добавить компонент (торт, площадка, флорист…)"
                  value={form.title}
                  onChange={(e) => setItemForms((p) => ({ ...p, [plan.id]: { ...form, title: e.target.value } }))}
                  maxLength={200}
                />
                <Input
                  className="w-full sm:w-32"
                  type="number"
                  min={0}
                  placeholder="₽"
                  value={form.price}
                  onChange={(e) => setItemForms((p) => ({ ...p, [plan.id]: { ...form, price: e.target.value } }))}
                  aria-label="Стоимость компонента"
                />
                <Button size="sm" onClick={() => addItem(plan.id)}>
                  <Plus className="h-4 w-4 mr-1" /> Добавить
                </Button>
              </div>
            </Card>
          );
        })
      )}
    </div>
  );
}
