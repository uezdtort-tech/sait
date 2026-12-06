"use client";

/**
 * Вкладка «Способы оплаты» админ-панели.
 *
 * Глобальные переключатели платёжных маршрутов:
 *   • Маршрут А — оплата через Conditera (YooKassa);
 *   • Маршрут Б — прямые платежи кондитеру (банковский перевод).
 *
 * Отключение админом перекрывает настройки кондитеров: способ, выключенный
 * глобально, кондитер включить не может. Все изменения фиксируются в
 * payment_settings_history (кто/что/когда) — история отображается ниже.
 */
import * as React from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { CreditCard, ArrowRightLeft, Landmark, History, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { csrfFetch, getSessionAuthHeaders } from "@/lib/api-client";

interface PaymentConfig {
  yookassa: boolean;
  direct: boolean;
  bankTransfer: boolean;
}

interface HistoryRow {
  id: string;
  changes: PaymentConfig;
  createdAt: string;
  changedByEmail: string;
}

export function AdminPaymentMethodsTab(): React.JSX.Element {
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [config, setConfig] = React.useState<PaymentConfig>({
    yookassa: true,
    direct: true,
    bankTransfer: true,
  });
  const [history, setHistory] = React.useState<HistoryRow[]>([]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getSessionAuthHeaders();
      const res = await csrfFetch("/api/admin/payment-methods", { headers });
      if (res.ok) {
        const data = (await res.json()) as { config: PaymentConfig; history: HistoryRow[] };
        setConfig(data.config);
        setHistory(data.history ?? []);
      } else {
        toast.error("Не удалось загрузить настройки способов оплаты");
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

  async function save(next: PaymentConfig) {
    setSaving(true);
    try {
      const headers = await getSessionAuthHeaders();
      const res = await csrfFetch("/api/admin/payment-methods", {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; config?: PaymentConfig; error?: string }
        | null;
      if (res.ok && data?.ok && data.config) {
        setConfig(data.config);
        toast.success("Способы оплаты обновлены");
        await load();
      } else {
        toast.error("Не удалось сохранить", { description: data?.error });
      }
    } catch {
      toast.error("Ошибка сети — попробуйте ещё раз");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4 p-1">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4 p-1">
      <div className="flex items-center gap-2">
        <CreditCard className="h-5 w-5 text-primary" aria-hidden="true" />
        <h1 className="font-display text-xl font-bold">Способы оплаты</h1>
      </div>

      <Card className="p-4 sm:p-6 space-y-5">
        {/* Маршрут А */}
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span className="text-sm font-medium">Оплата через Conditera (YooKassa)</span>
            </div>
            <p className="text-xs text-muted-foreground max-w-lg">
              Маршрут А: деньги идут через платформу — эскроу 24 ч, комиссия платформы,
              выплаты кондитерам из баланса. Выключение скрывает онлайн-оплату у всех кондитеров.
            </p>
          </div>
          <Switch
            checked={config.yookassa}
            disabled={saving}
            onCheckedChange={(v) => save({ ...config, yookassa: v })}
            aria-label="Оплата через Conditera"
          />
        </div>

        <Separator />

        {/* Маршрут Б */}
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <ArrowRightLeft className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span className="text-sm font-medium">Прямые платежи кондитеру</span>
            </div>
            <p className="text-xs text-muted-foreground max-w-lg">
              Маршрут Б: покупатель платит кондитеру напрямую, без прохождения денег через
              платёжный контур платформы. Не создаёт эскроу, не увеличивает баланс платформы.
              Подтверждение кондитера — заявление о получении, не банковская сверка.
            </p>
          </div>
          <Switch
            checked={config.direct}
            disabled={saving}
            onCheckedChange={(v) => {
              // Отключение маршрута Б выключает и банковский перевод.
              save(v ? { ...config, direct: true } : { ...config, direct: false, bankTransfer: false });
            }}
            aria-label="Прямые платежи кондитеру"
          />
        </div>

        <Separator />

        {/* Банковский перевод */}
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <Landmark className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span className="text-sm font-medium">Банковский перевод кондитеру</span>
            </div>
            <p className="text-xs text-muted-foreground max-w-lg">
              Конкретный прямой способ: покупатель переводит по реквизитам кондитера с назначением
              платежа. Часть маршрута «Прямые платежи» — включается только вместе с ним.
            </p>
          </div>
          <Switch
            checked={config.bankTransfer && config.direct}
            disabled={saving || !config.direct}
            onCheckedChange={(v) => save({ ...config, bankTransfer: v })}
            aria-label="Банковский перевод"
          />
        </div>
      </Card>

      {/* История изменений */}
      <Card className="p-4 sm:p-6 space-y-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-sm font-semibold">История изменений настроек</h2>
        </div>
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground py-3 text-center">
            Изменений пока не было — значения по умолчанию заданы миграцией.
          </p>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {history.map((h) => (
              <div key={h.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-xs">
                <span className="text-muted-foreground shrink-0">
                  {new Date(h.createdAt).toLocaleString("ru-RU")}
                </span>
                <span className="font-medium">{h.changedByEmail}</span>
                <Badge variant="outline" className="gap-1">
                  YooKassa {h.changes.yookassa ? "вкл" : "выкл"}
                </Badge>
                <Badge variant="outline" className="gap-1">
                  прямые {h.changes.direct ? "вкл" : "выкл"}
                </Badge>
                <Badge variant="outline" className="gap-1">
                  перевод {h.changes.bankTransfer ? "вкл" : "выкл"}
                </Badge>
                {saving && <Loader2 className="h-3 w-3 animate-spin" />}
              </div>
            ))}
          </div>
        )}
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={saving}>
            Обновить
          </Button>
        </div>
      </Card>
    </div>
  );
}
