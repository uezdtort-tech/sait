"use client";

/**
 * confectioner-recipe-acceptances-tab.tsx — «Рецепты к производству»
 * (P0 из ревью кабинетов: docs/domain/roles-cabinets-additions.md, блок
 * CONFECTIONER, п. «Принятые чужие рецепты»).
 *
 * Данные: реальный API /api/confectioner/recipe-acceptances
 * (GET с join рецепта, PATCH action=pause|resume|remove) → таблица
 * recipe_acceptances (канон — миграция 0092).
 *
 * Показывает: ценовой диапазон, срок подготовки, способы получения,
 * статус на витрине рецепта. Действия: пауза / возобновление /
 * снять с производства. Пустое состояние = CTA в маркетплейс рецептов.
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
  BookOpen, Pause, Play, X, RefreshCw, Clock, Truck, Store, Wallet,
} from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/finance";
import { SidebarStat, EmptyState, LoadingState } from "@/components/dashboard/_shared";
import { toast } from "sonner";

interface AcceptanceRow {
  id: string;
  recipe_id: string;
  price_from: number;
  price_to: number | null;
  prep_days: number;
  delivery: boolean;
  self_pickup: boolean;
  notes: string | null;
  status: string;
  created_at: string;
  recipe?: {
    id: string;
    title: string;
    image_url: string | null;
    servings: number;
    difficulty: string;
  } | null;
}

const STATUS_BADGES: Record<string, { label: string; className: string }> = {
  active: { label: "На витрине", className: "bg-emerald-100 text-emerald-700" },
  paused: { label: "На паузе", className: "bg-amber-100 text-amber-700" },
};

const DIFFICULTY_LABELS: Record<string, string> = {
  easy: "лёгкий",
  medium: "средний",
  hard: "сложный",
};

export function ConfectionerRecipeAcceptancesTab(): React.JSX.Element {
  const [items, setItems] = React.useState<AcceptanceRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const load = React.useCallback(async (): Promise<void> => {
    setError(null);
    try {
      const res = await fetch("/api/confectioner/recipe-acceptances", { cache: "no-store" });
      const json = (await res.json()) as { acceptances?: AcceptanceRow[]; error?: string };
      if (!res.ok) throw new Error(json.error || "Не удалось загрузить список");
      setItems(json.acceptances || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
      setItems([]);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const patch = async (id: string, action: "pause" | "resume" | "remove"): Promise<void> => {
    setBusyId(id);
    try {
      const res = await fetch(
        `/api/confectioner/recipe-acceptances?id=${encodeURIComponent(id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        }
      );
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Не удалось изменить статус");
      toast.success(
        action === "pause"
          ? "Рецепт поставлен на паузу"
          : action === "resume"
            ? "Рецепт снова на витрине"
            : "Рецепт снят с производства"
      );
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setBusyId(null);
    }
  };

  if (items === null && !error) return <LoadingState message="Загружаем принятые рецепты..." />;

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

  const activeCount = items!.filter((i) => i.status === "active").length;
  const pausedCount = items!.filter((i) => i.status === "paused").length;
  const avgPrepDays =
    items!.length > 0
      ? Math.round(items!.reduce((s, i) => s + i.prep_days, 0) / items!.length)
      : 0;

  if (items!.length === 0) {
    return (
      <EmptyState
        icon={BookOpen}
        title="Нет принятых рецептов"
        text="Найдите рецепты в маркетплейсе и подтвердите готовность печь по ним — покупатели увидят это на карточке рецепта."
        action="Открыть маркетплейс рецептов"
        onAction={() => {
          window.location.href = "/recipes";
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <SidebarStat icon={BookOpen} label="На витрине" value={String(activeCount)} color="text-emerald-600 bg-emerald-100" />
        <SidebarStat icon={Pause} label="На паузе" value={String(pausedCount)} color="text-amber-600 bg-amber-100" />
        <SidebarStat icon={Clock} label="Средний срок подготовки" value={`${avgPrepDays} дн.`} color="text-blue-600 bg-blue-100" />
      </div>

      <div className="space-y-3">
        {items!.map((acc) => {
          const badge = STATUS_BADGES[acc.status] || STATUS_BADGES.paused;
          const isPaused = acc.status === "paused";
          return (
            <Card key={acc.id} className="p-4 border-border/60">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold truncate">
                      {acc.recipe?.title || "Рецепт"}
                    </h3>
                    <Badge variant="outline" className={`text-[10px] border-transparent ${badge.className}`}>
                      {badge.label}
                    </Badge>
                    {acc.recipe?.difficulty && (
                      <Badge variant="outline" className="text-[10px]">
                        {DIFFICULTY_LABELS[acc.recipe.difficulty] || acc.recipe.difficulty}
                      </Badge>
                    )}
                  </div>
                  <div className="text-sm text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-1">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" /> Заказ за {acc.prep_days} дн.
                    </span>
                    {acc.delivery && (
                      <span className="inline-flex items-center gap-1">
                        <Truck className="h-3.5 w-3.5" /> Доставка
                      </span>
                    )}
                    {acc.self_pickup && (
                      <span className="inline-flex items-center gap-1">
                        <Store className="h-3.5 w-3.5" /> Самовывоз
                      </span>
                    )}
                  </div>
                  {acc.notes && (
                    <p className="text-xs text-muted-foreground mt-1.5 line-clamp-2">{acc.notes}</p>
                  )}
                </div>

                <div className="text-right shrink-0">
                  <div className="font-display font-bold inline-flex items-center gap-1">
                    <Wallet className="h-4 w-4 text-muted-foreground" />
                    {formatCurrency(acc.price_from)}
                    {acc.price_to != null && ` — ${formatCurrency(acc.price_to)}`}
                  </div>
                  {acc.price_to == null && (
                    <div className="text-xs text-muted-foreground">от, далее договорная</div>
                  )}
                  <div className="text-xs text-muted-foreground mt-1">
                    принято {formatDate(acc.created_at)}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 mt-3 pt-3 border-t border-border/60">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busyId === acc.id}
                  onClick={() => void patch(acc.id, isPaused ? "resume" : "pause")}
                >
                  {isPaused ? <Play className="h-4 w-4 mr-1" /> : <Pause className="h-4 w-4 mr-1" />}
                  {isPaused ? "Возобновить" : "Пауза"}
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-rose-600 hover:text-rose-700"
                      disabled={busyId === acc.id}
                    >
                      <X className="h-4 w-4 mr-1" /> Снять с производства
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Снять рецепт с производства?</AlertDialogTitle>
                      <AlertDialogDescription>
                        «{acc.recipe?.title || "Рецепт"}» исчезнет из вашего списка, а на
                        карточке рецепта исчезнет отметка, что вы печёте по нему. При
                        необходимости принять рецепт снова можно из маркетплейса.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Оставить</AlertDialogCancel>
                      <AlertDialogAction
                        className="bg-rose-600 hover:bg-rose-700"
                        onClick={() => void patch(acc.id, "remove")}
                      >
                        Снять
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
