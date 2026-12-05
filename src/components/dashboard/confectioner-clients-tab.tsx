"use client";

/**
 * ConfectionerClientsTab — вкладка «Клиенты» кабинета кондитера.
 *
 * Z-clients (2026-12): собственный CRM-lite сервис площадки:
 *   1) Аналитика клиентов — LTV, средний чек, повторные vs новые, удержание
 *      (GET /api/confectioner/customer-insights).
 *   2) Синхронизация расписания с внешним календарём — персональный ICS-фид
 *      (GET /api/confectioner/calendar-feed → ссылка для Google/Яндекс/Apple).
 *
 * Источник данных — реальные заказы кондитера; агрегации считает сервер.
 */
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Users, Repeat, UserPlus, Wallet, CalendarClock, Copy, Download,
  ExternalLink, RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { fetchWithAuthRetry } from "@/lib/api-client";
import { formatCurrency, formatDate } from "@/lib/finance";
import { SidebarStat, LoadingState, ErrorState } from "@/components/dashboard/_shared";

// Типы ответа GET /api/confectioner/customer-insights (дублируются локально —
// type-only import из route.ts тянет серверные зависимости в клиентский бандл)
interface CustomerInsight {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  city: string | null;
  ordersCount: number;
  totalSpent: number;
  avgCheck: number;
  cancelledCount: number;
  firstOrderAt: string;
  lastOrderAt: string;
  repeat: boolean;
}

interface CustomerInsightsResponse {
  summary: {
    totalCustomers: number;
    repeatCustomers: number;
    newThisMonth: number;
    avgCheck: number;
    retentionPercent: number;
    totalRevenue: number;
  };
  customers: CustomerInsight[];
}

interface CalendarFeedInfo {
  feedUrl: string;
  absoluteUrl: string;
  googleUrl: string;
  eventCount: number | null;
}

export function ConfectionerClientsTab(): React.JSX.Element {
  const [insights, setInsights] = React.useState<CustomerInsightsResponse | null>(null);
  const [feed, setFeed] = React.useState<CalendarFeedInfo | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<Error | null>(null);

  const load = React.useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [insightsRes, feedRes] = await Promise.all([
        fetchWithAuthRetry("/api/confectioner/customer-insights"),
        fetchWithAuthRetry("/api/confectioner/calendar-feed"),
      ]);
      if (!insightsRes.ok) {
        throw new Error(`Не удалось загрузить аналитику клиентов (${insightsRes.status})`);
      }
      setInsights((await insightsRes.json()) as CustomerInsightsResponse);
      // Фид не критичен — при ошибке просто не показываем карточку синхронизации
      if (feedRes.ok) {
        setFeed((await feedRes.json()) as CalendarFeedInfo);
      }
    } catch (e) {
      setError(e instanceof Error ? e : new Error("Неизвестная ошибка"));
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const copyFeedUrl = async () => {
    if (!feed) return;
    try {
      await navigator.clipboard.writeText(feed.absoluteUrl);
      toast.success("Ссылка-фид скопирована");
    } catch {
      toast.error("Не удалось скопировать — выделите ссылку вручную");
    }
  };

  if (isLoading) return <LoadingState message="Считаем аналитику клиентов..." />;
  if (error) return <ErrorState error={error} onRetry={() => void load()} />;

  const summary = insights?.summary;
  const customers = insights?.customers || [];

  return (
    <div className="space-y-6" data-testid="confectioner-clients-tab">
      {/* === Summary === */}
      <section aria-label="Сводка по клиентам" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <SidebarStat
          icon={Users}
          label="Всего клиентов"
          value={String(summary?.totalCustomers ?? 0)}
          color="text-blue-600 bg-blue-100"
        />
        <SidebarStat
          icon={Repeat}
          label="Повторных"
          value={String(summary?.repeatCustomers ?? 0)}
          color="text-emerald-600 bg-emerald-100"
        />
        <SidebarStat
          icon={UserPlus}
          label="Новых за 30 дней"
          value={String(summary?.newThisMonth ?? 0)}
          color="text-purple-600 bg-purple-100"
        />
        <SidebarStat
          icon={Wallet}
          label="Средний чек"
          value={formatCurrency(summary?.avgCheck ?? 0)}
          color="text-amber-600 bg-amber-100"
        />
      </section>

      {/* === Синхронизация с внешним календарём (ICS-фид) === */}
      {feed && (
        <Card className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-emerald-100 p-2 text-emerald-700">
                <CalendarClock className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-semibold">Календарь заказов — синхронизация</h3>
                <p className="text-sm text-muted-foreground">
                  Даты доставок ваших заказов в Google / Яндекс / Apple календаре
                  {typeof feed.eventCount === "number" ? ` — ${feed.eventCount} событий (±2 месяца)` : ""}
                </p>
              </div>
            </div>
            <Badge variant="secondary" className="font-mono text-xs">ICS-фид</Badge>
          </div>

          <div className="mt-4 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                readOnly
                value={feed.absoluteUrl}
                aria-label="Ссылка-фид расписания заказов"
                className="flex-1 font-mono text-xs"
                onFocus={(e) => e.currentTarget.select()}
              />
              <Button variant="outline" onClick={copyFeedUrl} className="shrink-0">
                <Copy className="mr-2 h-4 w-4" aria-hidden="true" /> Копировать
              </Button>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button asChild className="flex-1 bg-emerald-600 text-white hover:bg-emerald-700">
                <a href={feed.googleUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" />
                  Добавить в Google Календарь
                </a>
              </Button>
              <Button asChild variant="outline" className="flex-1">
                <a href={feed.feedUrl} download="conditera-orders.ics">
                  <Download className="mr-2 h-4 w-4" aria-hidden="true" />
                  Скачать .ics
                </a>
              </Button>
              <Button variant="ghost" onClick={() => void load()} className="shrink-0">
                <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" /> Обновить
              </Button>
            </div>

            <p className="text-xs text-muted-foreground">
              Ссылка персональная — она открывает расписание ваших заказов, не передавайте её третьим лицам.
              Для Яндекс.Календаря: «Подписка на календарь» → вставьте скопированную ссылку.
            </p>
          </div>
        </Card>
      )}

      {/* === Список клиентов === */}
      <Card className="p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">
            Клиенты <span className="text-muted-foreground">({customers.length})</span>
          </h3>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Repeat className="h-4 w-4" aria-hidden="true" />
            Удержание: <strong className="text-foreground">{summary?.retentionPercent ?? 0}%</strong>
          </div>
        </div>

        {customers.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Пока нет заказов — клиенты появятся здесь после первого заказа.
          </p>
        ) : (
          <div className="max-h-96 space-y-2 overflow-y-auto pr-2">
            {customers.map((c) => (
              <ClientRow key={c.id} customer={c} />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function ClientRow({ customer }: { customer: CustomerInsight }): React.JSX.Element {
  const initials = (customer.name || "К")
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div
      className="flex flex-wrap items-center gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/50"
      data-testid="client-row"
    >
      <Avatar className="h-9 w-9">
        {customer.avatar ? (
          <AvatarImage src={customer.avatar} alt={`Аватар ${customer.name}`} />
        ) : null}
        <AvatarFallback>{initials}</AvatarFallback>
      </Avatar>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium">{customer.name}</span>
          {customer.repeat && (
            <Badge variant="secondary" className="shrink-0 text-[10px]">постоянный</Badge>
          )}
          {customer.cancelledCount > 0 && (
            <Badge variant="outline" className="shrink-0 text-[10px] text-red-600">
              отмен: {customer.cancelledCount}
            </Badge>
          )}
        </div>
        <div className="truncate text-xs text-muted-foreground">
          {customer.email}
          {customer.city ? ` · ${customer.city}` : ""}
          {" · "}последний заказ: {formatDate(customer.lastOrderAt)}
        </div>
      </div>

      <div className="flex shrink-0 gap-6 text-right">
        <div>
          <div className="text-sm font-semibold text-emerald-700">{formatCurrency(customer.totalSpent)}</div>
          <div className="text-[10px] text-muted-foreground">LTV</div>
        </div>
        <div>
          <div className="text-sm font-semibold">{customer.ordersCount}</div>
          <div className="text-[10px] text-muted-foreground">заказов</div>
        </div>
        <div className="hidden sm:block">
          <div className="text-sm font-semibold">{formatCurrency(customer.avgCheck)}</div>
          <div className="text-[10px] text-muted-foreground">средний</div>
        </div>
      </div>
    </div>
  );
}
