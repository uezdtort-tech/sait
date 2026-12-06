"use client";

/**
 * /checkout/pay/[orderId] — СТРАНИЦА-ЗАГЛУШКА платёжного шлюза (dev-only).
 *
 * Имитирует redirect-подтверждение YooKassa: покупатель видит сумму, заказ и
 * форму карты, может «оплатить» или «отказаться». Кнопки отправляют событие
 * провайдера в НАСТОЯЩИЙ webhook (/api/payment/mock-confirm → /api/payment/webhook),
 * поэтому escrow/журнал/уведомления отрабатывают так же, как в бою.
 *
 * Границы: в production этот URL никогда не выдаётся (/api/payment/create и
 * /api/checkout отдают 503/fail-closed без боевых ключей), а POST
 * /api/payment/mock-confirm возвращает 404. Страница дополнительно
 * проверяет ответ API и честно показывает «шлюз не настроен».
 */

import { use, Suspense, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Banknote, CreditCard, Loader2, ShieldCheck, TriangleAlert, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { formatCurrency } from "@/lib/finance";
import { csrfFetch, getSessionAuthHeaders } from "@/lib/api-client";
import { toast } from "sonner";

interface PayOrder {
  id: string;
  number: string;
  total: number;
  status: string;
  payment_status: string;
  payment_method?: string | null;
}

function MockPayContent({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [order, setOrder] = useState<PayOrder | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState<"succeed" | "cancel" | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!orderId) {
        setLoadError("Не указан заказ");
        setLoading(false);
        return;
      }
      try {
        const headers = await getSessionAuthHeaders();
        const res = await csrfFetch(`/api/orders/${encodeURIComponent(orderId)}`, { headers });
        if (!res.ok) {
          if (!cancelled) setLoadError(res.status === 401 ? "Войдите в аккаунт" : "Заказ не найден");
          return;
        }
        const data = (await res.json()) as { order?: PayOrder };
        if (!cancelled) {
          if (data.order) setOrder(data.order);
          else setLoadError("Заказ не найден");
        }
      } catch {
        if (!cancelled) setLoadError("Не удалось загрузить заказ");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [orderId]);

  async function submit(action: "succeed" | "cancel") {
    if (!orderId || processing) return;
    setProcessing(action);
    try {
      const headers = await getSessionAuthHeaders();
      const res = await csrfFetch("/api/payment/mock-confirm", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, action }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        toast.error(data?.error || "Не удалось обработать платёж");
        setProcessing(null);
        return;
      }
      toast.success(
        action === "succeed"
          ? "Платёж проведён через webhook — деньги на защищённом счёте"
          : "Платёж отменён"
      );
      router.push(`/checkout/success?orderId=${encodeURIComponent(orderId)}`);
    } catch {
      toast.error("Ошибка сети — попробуйте ещё раз");
      setProcessing(null);
    }
  }

  if (loading) {
    return (
      <div className="container mx-auto px-4 py-20 text-center">
        <Loader2 className="h-8 w-8 animate-spin mx-auto text-muted-foreground" />
        <p className="text-sm text-muted-foreground mt-3">Открываем платёжную форму…</p>
      </div>
    );
  }

  if (loadError || !order) {
    return (
      <div className="container mx-auto px-4 py-20 text-center max-w-md">
        <XCircle className="h-12 w-12 mx-auto text-muted-foreground" />
        <h1 className="font-display text-xl font-bold mt-4 mb-2">Платёж недоступен</h1>
        <p className="text-sm text-muted-foreground mb-6">{loadError}</p>
        <Button onClick={() => router.push("/dashboard")}>В личный кабинет</Button>
      </div>
    );
  }

  if (["escrow", "succeeded", "released"].includes(order.payment_status)) {
    return (
      <div className="container mx-auto px-4 py-20 text-center max-w-md">
        <ShieldCheck className="h-12 w-12 mx-auto text-emerald-600" />
        <h1 className="font-display text-xl font-bold mt-4 mb-2">Заказ уже оплачен</h1>
        <Button className="mt-4" onClick={() => router.push(`/checkout/success?orderId=${encodeURIComponent(orderId)}`)}>
          Открыть чек заказа
        </Button>
      </div>
    );
  }

  if (order.payment_method === "direct") {
    return (
      <div className="container mx-auto px-4 py-20 text-center max-w-md">
        <XCircle className="h-12 w-12 mx-auto text-amber-500" />
        <h1 className="font-display text-xl font-bold mt-4 mb-2">Прямой платёж</h1>
        <p className="text-sm text-muted-foreground mb-6">
          Этот заказ оплачивается напрямую кондитеру по реквизитам — платёжный шлюз не используется.
        </p>
        <Button onClick={() => router.push(`/checkout/success?orderId=${encodeURIComponent(orderId)}`)}>
          Открыть чек заказа
        </Button>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8 lg:py-12 max-w-lg">
      {/* Баннер тестового режима */}
      <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 mb-4 flex items-start gap-2">
        <TriangleAlert className="h-4 w-4 mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
        <div className="text-xs">
          <p className="font-semibold text-amber-700 dark:text-amber-400">
            Тестовый режим — заглушка платёжного шлюза
          </p>
          <p className="text-muted-foreground mt-0.5">
            Реальные деньги не списываются. Подтверждение проходит через боевой webhook-конвейер
            (escrow, журнал операций, уведомления) — после подключения ключей YooKassa эта страница
            автоматически заменится настоящей оплатой.
          </p>
        </div>
      </div>

      <Card className="p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-semibold">
            <CreditCard className="h-5 w-5 text-primary" aria-hidden="true" />
            <span>Платёжный шлюз (заглушка)</span>
          </div>
          <span className="text-xs text-muted-foreground">Тест</span>
        </div>

        <div className="rounded-lg bg-muted/50 p-4 text-center">
          <p className="text-xs text-muted-foreground">Сумма к оплате</p>
          <p className="text-3xl font-bold tnum mt-1">{formatCurrency(Number(order.total))}</p>
          <p className="text-xs text-muted-foreground mt-1">
            Заказ №{order.number} · «Уездный кондитер»
          </p>
        </div>

        <Separator />

        {/* Имитация платёжной формы — поля заблокированы, значения тестовые */}
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground" htmlFor="mock-card-number">
              Номер карты
            </label>
            <Input
              id="mock-card-number"
              value="5536 9138 1234 5678"
              readOnly
              disabled
              className="tnum bg-muted/30"
              aria-label="Номер тестовой карты"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground" htmlFor="mock-card-exp">
                Срок действия
              </label>
              <Input id="mock-card-exp" value="12/29" readOnly disabled className="tnum bg-muted/30" />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground" htmlFor="mock-card-cvc">
                CVC
              </label>
              <Input id="mock-card-cvc" value="•••" readOnly disabled className="tnum bg-muted/30" />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <Button
            onClick={() => submit("succeed")}
            disabled={processing !== null}
            size="lg"
            className="w-full"
          >
            {processing === "succeed" ? (
              <Loader2 className="h-4 w-4 mr-1 animate-spin" />
            ) : (
              <Banknote className="h-4 w-4 mr-1" />
            )}
            {processing === "succeed" ? "Подтверждаем платёж…" : `Оплатить ${formatCurrency(Number(order.total))}`}
          </Button>
          <Button
            variant="outline"
            onClick={() => submit("cancel")}
            disabled={processing !== null}
            className="w-full"
          >
            {processing === "cancel" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <XCircle className="h-4 w-4 mr-1" />}
            {processing === "cancel" ? "Отменяем…" : "Отказаться от оплаты"}
          </Button>
        </div>

        <p className="text-[11px] leading-snug text-muted-foreground text-center">
          «Оплатить» отправляет событие payment.succeeded в webhook платформы — заказ перейдёт в
          статус «деньги на защищённом счёте». «Отказаться» — payment.canceled, оплата останется
          доступной позже.
        </p>
      </Card>
    </div>
  );
}

export default function MockPayPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = use(params);
  return (
    <Suspense
      fallback={
        <div className="container mx-auto px-4 py-20 text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto text-muted-foreground" />
        </div>
      }
    >
      <MockPayContent orderId={orderId} />
    </Suspense>
  );
}
