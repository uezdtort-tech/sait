"use client";

/**
 * /checkout/success — статус заказа после оформления/оплаты.
 *
 * Сюда ведут:
 *   • return_url YooKassa:  /checkout/success?orderId=<uuid>   (POST /api/checkout)
 *   • stub payment URL:     /checkout/success?orderId=<uuid>&demo=true (dev без YooKassa)
 *
 * Показывает: номер заказа, состав с параметрами (кастомизация товаров и
 * снимок конфига конструктора), дату/способ получения, СЕРВЕРНЫЕ суммы,
 * человеческие статусы оплаты/заказа. Если оплата ещё pending — кнопка
 * «Оплатить» → POST /api/payment/create {orderId} → redirect на paymentUrl.
 *
 * Данные: GET /api/orders/[id] (auth Bearer/cookie; только свой заказ —
 * ownership-проверка на сервере).
 */

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Clock, CreditCard, Loader2, PackageCheck, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { formatCurrency } from "@/lib/finance";
import { builderConfigParams, type CakeBuilderConfig } from "@/lib/cake-builder-pricing";
import { csrfFetch, getSessionAuthHeaders } from "@/lib/api-client";
import { toast } from "sonner";

interface SuccessOrderItem {
  product_title: string;
  quantity: number;
  unit_price: number;
  total: number;
  selected_attributes: Record<string, unknown> | null;
}

interface DirectPaymentInfo {
  id: string;
  amount: number;
  method: string;
  status: string;
  destination: {
    bankAccount?: string | null;
    bankName?: string | null;
    bankBik?: string | null;
    recipientName?: string | null;
  };
  paymentPurpose: string;
  buyerNote: string | null;
  disputeReason: string | null;
  resolutionNote: string | null;
  confirmedAt: string | null;
  claimedAt?: string | null;
  claimNote?: string | null;
  rejectedAt?: string | null;
  rejectReason?: string | null;
}

interface SuccessOrder {
  id: string;
  number: string;
  status: string;
  payment_status: string;
  payment_method?: string | null;
  subtotal: number | null;
  delivery_cost: number | null;
  discount: number | null;
  total: number;
  promo_code: string | null;
  delivery_date: string | null;
  delivery_type: string | null;
  delivery_address: string | null;
  delivery_city: string | null;
  notes: string | null;
  items?: SuccessOrderItem[];
  payment?: Array<{ status: string; amount: number; refund_amount?: number | null }> | null;
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  PENDING: "Заказ принят — ждём подтверждения кондитера",
  CONFIRMED: "Заказ подтверждён кондитером",
  PREPARING: "Готовится",
  READY: "Готов к выдаче",
  IN_DELIVERY: "В доставке",
  DELIVERED: "Доставлен",
  COMPLETED: "Выполнен",
  CANCELLED: "Отменён",
  REFUNDED: "Возврат оформлен",
};

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: "Ожидает оплаты",
  waiting_for_capture: "Платёж обрабатывается",
  succeeded: "Оплачено",
  escrow: "Оплачено (деньги на защищённом счёте)",
  released: "Оплачено",
  cancelled: "Платёж отменён",
  refunded: "Возвращено",
};

const DIRECT_PAYMENT_STATUS_LABELS: Record<string, string> = {
  awaiting_payment: "Ожидает перевода по реквизитам",
  payment_claimed: "Вы отметили оплату — ждём подтверждения кондитера",
  confirmed: "Кондитер подтвердил получение платежа",
  disputed: "Открыт спор — ожидает решения администратора",
  cancelled: "Прямой платёж отменён",
};

/** custom-позиция: order_items.selected_attributes = снимок конфига конструктора. */
function isBuilderConfigSnapshot(attrs: Record<string, unknown>): boolean {
  return typeof attrs.productType === "string";
}

function itemParams(item: SuccessOrderItem): Array<{ label: string; value: string }> {
  const attrs = item.selected_attributes;
  if (!attrs || typeof attrs !== "object") return [];
  if (isBuilderConfigSnapshot(attrs)) {
    return builderConfigParams(attrs as unknown as CakeBuilderConfig);
  }
  const out: Array<{ label: string; value: string }> = [];
  const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  if (s(attrs.filling)) out.push({ label: "Начинка", value: s(attrs.filling) });
  if (s(attrs.coating)) out.push({ label: "Покрытие", value: s(attrs.coating) });
  if (s(attrs.decoration)) out.push({ label: "Декор", value: s(attrs.decoration) });
  if (s(attrs.inscription)) out.push({ label: "Надпись", value: s(attrs.inscription) });
  return out;
}

function CheckoutSuccessContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const orderId = searchParams.get("orderId") || "";
  const isDemo = searchParams.get("demo") === "true";

  const [order, setOrder] = useState<SuccessOrder | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  // Маршрут Б: реквизиты прямого платежа (банковский перевод кондитеру)
  const [directPayment, setDirectPayment] = useState<DirectPaymentInfo | null>(null);
  const [disputeReason, setDisputeReason] = useState("");
  const [disputing, setDisputing] = useState(false);
  // Этап 1: отметка покупателя «Я оплатил» (заявление, не банковская сверка)
  const [claimNote, setClaimNote] = useState("");
  const [claiming, setClaiming] = useState(false);
  // Заявка на возврат (двухступенчатая модель: заявка → решение админа)
  const [refundInfo, setRefundInfo] = useState<{
    refunds: Array<{ id: string; amount: number; status: string; reason: string | null }>;
    payment: { id: string; amount: number; refund_amount: number | null } | null;
  } | null>(null);
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundReason, setRefundReason] = useState("");
  const [refundSending, setRefundSending] = useState(false);

  const loadOrder = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!orderId) {
        setLoadError("Не указан номер заказа в адресе страницы");
        setLoading(false);
        return;
      }
      // P1.1: polling-обновления — тихие (без спиннера каждые 4 с)
      if (!opts?.silent) setLoading(true);
      try {
        const headers = await getSessionAuthHeaders();
        const res = await csrfFetch(`/api/orders/${encodeURIComponent(orderId)}`, { headers });
        if (res.status === 401) {
          setLoadError("Войдите в аккаунт, чтобы увидеть заказ");
          return;
        }
        if (!res.ok) {
          setLoadError("Заказ не найден");
          return;
        }
        const data = (await res.json()) as { order?: SuccessOrder };
        if (data.order) {
          setOrder(data.order);
          setLoadError(null);
        } else if (!opts?.silent) {
          setLoadError("Заказ не найден");
        }
      } catch {
        if (!opts?.silent) setLoadError("Не удалось загрузить заказ");
      } finally {
        if (!opts?.silent) setLoading(false);
      }
    },
    [orderId]
  );

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  // Маршрут Б: если заказ оплачивается напрямую кондитеру — подтягиваем
  // реквизиты (снимок на момент заказа) и статус подтверждения.
  const isDirectOrder = order?.payment_method === "direct";
  const loadDirectPayment = useCallback(async () => {
    if (!orderId) return;
    try {
      const headers = await getSessionAuthHeaders();
      const res = await csrfFetch(`/api/orders/${encodeURIComponent(orderId)}/direct-payment`, {
        headers,
      });
      if (!res.ok) return;
      const data = (await res.json()) as { directPayment?: DirectPaymentInfo | null };
      setDirectPayment(data.directPayment ?? null);
    } catch {
      // Реквизиты недоступны — панель просто не показываем.
    }
  }, [orderId]);

  useEffect(() => {
    if (isDirectOrder) void loadDirectPayment();
  }, [isDirectOrder, loadDirectPayment]);

  // Возвраты: подтягиваем заявки и доступный к возврату остаток
  const loadRefundInfo = useCallback(async () => {
    if (!orderId) return;
    try {
      const headers = await getSessionAuthHeaders();
      const res = await csrfFetch(
        `/api/payment/refund?order_id=${encodeURIComponent(orderId)}`,
        { headers }
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        refunds?: Array<{ id: string; amount: number; status: string; reason: string | null }>;
        payment?: { id: string; amount: number; refund_amount: number | null } | null;
      };
      setRefundInfo({ refunds: data.refunds ?? [], payment: data.payment ?? null });
    } catch {
      // Возвраты недоступны — блок просто не показываем
    }
  }, [orderId]);

  const refundableStatuses = ["succeeded", "escrow", "released"];
  const canRequestRefund = Boolean(
    order &&
      refundableStatuses.includes(order.payment_status) &&
      order.payment_method !== "direct"
  );
  useEffect(() => {
    if (canRequestRefund) void loadRefundInfo();
  }, [canRequestRefund, loadRefundInfo]);

  async function submitRefundRequest() {
    if (!orderId || refundSending || !refundReason.trim() || !refundInfo?.payment) return;
    setRefundSending(true);
    try {
      const headers = await getSessionAuthHeaders();
      const res = await csrfFetch("/api/payment/refund", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json", "Idempotency-Key": `refund-req-${orderId}-${Date.now()}` },
        body: JSON.stringify({
          paymentId: refundInfo.payment.id,
          amount: (refundInfo.payment.amount ?? 0) - (refundInfo.payment.refund_amount ?? 0),
          reason: refundReason.trim(),
        }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
      if (res.ok) {
        toast.success(data?.message || "Заявка на возврат принята — решение примет администратор");
        setRefundOpen(false);
        setRefundReason("");
        await loadRefundInfo();
      } else {
        toast.error(data?.error || "Не удалось создать заявку на возврат");
      }
    } catch {
      toast.error("Ошибка сети — попробуйте ещё раз");
    } finally {
      setRefundSending(false);
    }
  }

  async function handleDispute() {
    if (!orderId || disputing || !disputeReason.trim()) return;
    setDisputing(true);
    try {
      const headers = await getSessionAuthHeaders();
      const res = await csrfFetch(`/api/orders/${encodeURIComponent(orderId)}/direct-payment`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "dispute", reason: disputeReason.trim() }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (res.ok) {
        setDisputeReason("");
        await loadDirectPayment();
        await loadOrder({ silent: true });
      } else {
        toast.error(data?.error || "Не удалось открыть спор");
      }
    } catch {
      toast.error("Ошибка сети — попробуйте ещё раз");
    } finally {
      setDisputing(false);
    }
  }

  // Этап 1: покупатель отмечает «Я оплатил». Это заявление покупателя:
  // заказ объявляется оплаченным ТОЛЬКО после подтверждения кондитера
  // (при расхождении кондитер отклоняет отметку — заказ остаётся на согласовании).
  async function handleClaimPaid() {
    if (!orderId || claiming) return;
    setClaiming(true);
    try {
      const headers = await getSessionAuthHeaders();
      const res = await csrfFetch(`/api/orders/${encodeURIComponent(orderId)}/direct-payment`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_paid", note: claimNote.trim() || undefined }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; alreadyClaimed?: boolean; alreadyConfirmed?: boolean; error?: string }
        | null;
      if (res.ok && data?.ok) {
        toast.success(
          data.alreadyConfirmed
            ? "Кондитер уже подтвердил получение"
            : data.alreadyClaimed
              ? "Вы уже отметили оплату — ждём подтверждения кондитера"
              : "Отметка принята — кондитер подтвердит получение платежа"
        );
        setClaimNote("");
        await loadDirectPayment();
        await loadOrder({ silent: true });
      } else {
        toast.error(data?.error || "Не удалось отметить оплату");
      }
    } catch {
      toast.error("Ошибка сети — попробуйте ещё раз");
    } finally {
      setClaiming(false);
    }
  }

  // Этап 1: пока отметка «оплатил» висит без подтверждения — лёгкий ограниченный
  // пулинг статуса прямого платежа (кондитер подтверждает в своём кабинете).
  const dpClaimed = directPayment?.status === "payment_claimed";
  useEffect(() => {
    if (!dpClaimed) return;
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      if (attempts > 50) {
        clearInterval(timer);
        return;
      }
      void loadDirectPayment().then(() => void loadOrder({ silent: true }));
    }, 6000);
    return () => clearInterval(timer);
  }, [dpClaimed, loadDirectPayment, loadOrder]);

  // P1.1 §9: лёгкий ограниченный polling пока платёж pending. Возврат с
  // платёжного шлюза часто опережает webhook — раньше страница навсегда
  // показывала «Ожидает оплаты» до ручного refresh. Ограничение: 15 попыток
  // × 4 с (~1 мин), потом останавливается (не бесконечный). Refresh страницы
  // перезапускает цикл — результат не ломается.
  const paymentPendingRaw = order ? order.payment_status === "pending" : false;
  useEffect(() => {
    if (!paymentPendingRaw) return;
    let attempts = 0;
    let cancelled = false;
    const timer = setInterval(() => {
      attempts += 1;
      if (attempts > 15) {
        clearInterval(timer);
        return;
      }
      void loadOrder({ silent: true }).then(() => {
        if (cancelled) return;
        // loadOrder обновит order → payment_status изменится → эффект
        // перезапустится/остановится сам
      });
    }, 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
    // NB: намеренно НЕ зависим от loadOrder-identity — цикл держится, пока
    // платёж pending (loadOrder стабилен: useCallback([orderId]))
  }, [paymentPendingRaw]);

  const paymentPending = paymentPendingRaw;

  async function handlePay() {
    if (!orderId || paying) return;
    setPaying(true);
    try {
      const headers = await getSessionAuthHeaders();
      const res = await csrfFetch("/api/payment/create", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      const data = (await res.json().catch(() => null)) as
        | { paymentUrl?: string; error?: string }
        | null;
      if (res.ok && data?.paymentUrl) {
        window.location.href = data.paymentUrl;
        return;
      }
      alert(data?.error || "Не удалось создать платёж");
    } catch {
      toast.error("Ошибка сети — попробуйте ещё раз");
    } finally {
      setPaying(false);
    }
  }

  if (loading) {
    return (
      <div className="container mx-auto px-4 py-20 text-center">
        <Loader2 className="h-8 w-8 animate-spin mx-auto text-muted-foreground" />
        <p className="text-sm text-muted-foreground mt-3">Загружаем заказ…</p>
      </div>
    );
  }

  if (loadError || !order) {
    return (
      <div className="container mx-auto px-4 py-20 text-center max-w-md">
        <XCircle className="h-12 w-12 mx-auto text-muted-foreground" />
        <h1 className="font-display text-xl font-bold mt-4 mb-2">Заказ не найден</h1>
        <p className="text-sm text-muted-foreground mb-6">{loadError}</p>
        <Button onClick={() => router.push("/dashboard")}>В личный кабинет</Button>
      </div>
    );
  }

  const paid = ["succeeded", "escrow", "released"].includes(order.payment_status);
  const subtotal = order.subtotal ?? order.total;
  const deliveryCost = order.delivery_cost ?? 0;
  const discount = order.discount ?? 0;

  return (
    <div className="container mx-auto px-4 py-8 lg:py-12 max-w-2xl">
      <Card className="p-6 lg:p-8 space-y-5">
        <div className="flex items-start gap-3">
          {paid ? (
            <CheckCircle2 className="h-10 w-10 shrink-0 text-emerald-600" aria-hidden="true" />
          ) : order.payment_status === "cancelled" ? (
            <XCircle className="h-10 w-10 shrink-0 text-red-500" aria-hidden="true" />
          ) : (
            <Clock className="h-10 w-10 shrink-0 text-amber-500" aria-hidden="true" />
          )}
          <div className="min-w-0">
            <h1 className="font-display text-xl lg:text-2xl font-bold">
              {paid ? "Заказ оплачен!" : ORDER_STATUS_LABELS[order.status] || "Заказ принят"}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Номер заказа: <span className="font-semibold text-foreground">{order.number}</span>
              {" "}· Оплата: <span className="font-medium text-foreground">
                {PAYMENT_STATUS_LABELS[order.payment_status] || order.payment_status}
              </span>
            </p>
            {isDemo && !paid && (
              <p className="text-xs text-muted-foreground mt-2">
                Демо-режим: платёжный шлюз не настроен. Оплатить можно позже из этого окна или
                личного кабинета.
              </p>
            )}
          </div>
        </div>

        <Separator />

        {/* Маршрут Б: реквизиты прямого платежа кондитеру */}
        {isDirectOrder && directPayment && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-4 space-y-3">
            <h2 className="text-sm font-semibold">Оплата напрямую кондитеру</h2>
            <p className="text-xs text-muted-foreground">
              Переведите сумму по реквизитам ниже в вашем банковском приложении и укажите
              назначение платежа. Кондитер подтвердит получение — статус заказа обновится.
            </p>
            <div className="text-sm space-y-1">
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Получатель</span>
                <span className="font-medium text-right">
                  {directPayment.destination.recipientName || "—"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Счёт</span>
                <span className="font-medium text-right tnum">
                  {directPayment.destination.bankAccount || "—"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Банк / БИК</span>
                <span className="font-medium text-right">
                  {directPayment.destination.bankName || "—"}
                  {directPayment.destination.bankBik ? ` · ${directPayment.destination.bankBik}` : ""}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Сумма</span>
                <span className="font-semibold tnum">{formatCurrency(Number(directPayment.amount))}</span>
              </div>
            </div>
            <div className="rounded-md bg-background/60 p-2">
              <div className="text-xs text-muted-foreground">Назначение платежа</div>
              <div className="text-sm font-medium break-words">{directPayment.paymentPurpose}</div>
            </div>
            <p className="text-xs font-medium">
              Статус платежа: {DIRECT_PAYMENT_STATUS_LABELS[directPayment.status] || directPayment.status}
            </p>
            {/* Этап 1: кондитер отклонил отметку об оплате — заказ остаётся на согласовании */}
            {directPayment.status === "awaiting_payment" && directPayment.rejectedAt && (
              <div className="rounded-md border border-red-500/40 bg-red-500/5 p-2">
                <p className="text-xs font-medium text-red-800">
                  Кондитер не подтвердил получение платежа
                  {directPayment.rejectReason ? `: ${directPayment.rejectReason}` : "."}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Проверьте перевод в своём банковском приложении (статус, сумма, реквизиты). Если
                  перевод прошёл — свяжитесь с кондитером в чате заказа или отметьте оплату ещё раз.
                </p>
              </div>
            )}
            {directPayment.resolutionNote && (
              <p className="text-xs text-muted-foreground">Решение по спору: {directPayment.resolutionNote}</p>
            )}
            {directPayment.status === "awaiting_payment" && (
              <div className="space-y-2">
                <div className="space-y-1.5">
                  <label htmlFor="claim-note" className="text-xs font-medium">
                    Перевели по реквизитам? Отметьте оплату — кондитер подтвердит получение
                  </label>
                  <input
                    id="claim-note"
                    value={claimNote}
                    onChange={(e) => setClaimNote(e.target.value)}
                    placeholder="Комментарий для кондитера (необязательно, например последние 4 цифры счёта)"
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    maxLength={500}
                  />
                </div>
                <Button onClick={handleClaimPaid} disabled={claiming} className="w-full sm:w-auto min-h-[44px]">
                  {claiming ? (
                    <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 mr-1" />
                  )}
                  {claiming ? "Отправляем…" : "Я оплатил"}
                </Button>
                <p className="text-xs text-muted-foreground">
                  Заказ перейдёт к производству после подтверждения кондитером. Отметка не объявляет
                  заказ оплаченным автоматически.
                </p>
                <Separator />
                <textarea
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  placeholder="Возникла проблема с оплатой? Опишите её (необязательно, не более 500 символов)"
                  className="w-full min-h-[60px] rounded-md border border-input bg-background px-3 py-2 text-sm"
                  maxLength={500}
                />
                <Button variant="outline" size="sm" onClick={handleDispute} disabled={disputing || !disputeReason.trim()}>
                  {disputing ? "Отправляем…" : "Сообщить о проблеме"}
                </Button>
              </div>
            )}
            {directPayment.status === "payment_claimed" && (
              <div className="rounded-md bg-background/60 p-3">
                <p className="text-sm font-medium flex items-center gap-2">
                  <Clock className="h-4 w-4 text-amber-500" aria-hidden="true" />
                  Ждём подтверждения кондитера
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Кондитер проверит поступление в своём банке и подтвердит получение — статус
                  обновится автоматически. Если он не подтвердит, заказ останется на согласовании.
                </p>
                {directPayment.claimNote && (
                  <p className="text-xs text-muted-foreground mt-1">
                    Ваш комментарий: {directPayment.claimNote}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Состав заказа — с сервера (order_items, снапшот цен) */}
        <div className="space-y-2">
          <h2 className="text-sm font-semibold">Состав заказа</h2>
          {(order.items || []).map((item, idx) => {
            const params = itemParams(item);
            // CB-REF: референс-фото из снимка конфига конструктора (Supabase Storage)
            const refPhoto =
              item.selected_attributes &&
              typeof item.selected_attributes === "object" &&
              typeof (item.selected_attributes as Record<string, unknown>).referencePhotoUrl ===
                "string"
                ? ((item.selected_attributes as Record<string, unknown>)
                    .referencePhotoUrl as string)
                : null;
            return (
              <div key={`${item.product_title}-${idx}`} className="flex gap-2 text-sm">
                <div className="flex-1 min-w-0">
                  <div className="font-medium truncate">{item.product_title}</div>
                  <div className="text-xs text-muted-foreground">
                    {item.quantity} × {formatCurrency(item.unit_price)}
                    {params.length > 0 && (
                      <span className="ml-1">
                        · {params.map((p) => `${p.label}: ${p.value}`).join(", ")}
                      </span>
                    )}
                  </div>
                  {refPhoto && (
                    <div className="mt-2 max-w-[180px] rounded-md border border-border overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={refPhoto}
                        alt={`Референс-фото: ${item.product_title}`}
                        className="w-full h-auto object-cover"
                        loading="lazy"
                        decoding="async"
                      />
                    </div>
                  )}
                </div>
                <div className="font-medium shrink-0 tnum">{formatCurrency(item.total)}</div>
              </div>
            );
          })}
          {(!order.items || order.items.length === 0) && (
            <p className="text-sm text-muted-foreground">Позиции заказа недоступны</p>
          )}
        </div>

        {/* Получение */}
        <div className="text-sm space-y-1">
          <div className="flex justify-between gap-2">
            <span className="text-muted-foreground">Получение</span>
            <span className="font-medium text-right">
              {order.delivery_type === "pickup" || order.delivery_type === "self_pickup"
                ? "Самовывоз"
                : "Доставка"}
              {order.delivery_date ? `, ${order.delivery_date}` : ""}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-muted-foreground">Адрес</span>
            <span className="font-medium text-right">
              {order.delivery_city || "—"}
              {order.delivery_address ? `, ${order.delivery_address}` : ""}
            </span>
          </div>
          {order.notes && (
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Комментарий</span>
              <span className="font-medium text-right">{order.notes}</span>
            </div>
          )}
        </div>

        <Separator />

        {/* Серверные суммы */}
        <div className="space-y-1.5 text-sm">
          <div className="flex justify-between text-muted-foreground">
            <span>Товары</span>
            <span className="tnum">{formatCurrency(subtotal)}</span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>Доставка</span>
            <span>{deliveryCost === 0 ? "Бесплатно" : formatCurrency(deliveryCost)}</span>
          </div>
          {discount > 0 && (
            <div className="flex justify-between text-emerald-600">
              <span>Скидка{order.promo_code ? ` (${order.promo_code})` : ""}</span>
              <span className="tnum">−{formatCurrency(discount)}</span>
            </div>
          )}
          <div className="flex justify-between font-semibold text-base pt-2 border-t">
            <span>Итого</span>
            <span className="tnum">{formatCurrency(order.total)}</span>
          </div>
        </div>

        {/* Заявка на возврат (маршрут А; прямые платежи решаются спором) */}
        {canRequestRefund && refundInfo?.payment && (
          <div className="rounded-lg border border-input bg-muted/30 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-sm font-semibold">Возврат средств</h2>
              {!refundOpen && (
                <Button variant="outline" size="sm" onClick={() => setRefundOpen(true)}>
                  Запросить возврат
                </Button>
              )}
            </div>
            {(refundInfo.refunds || []).length > 0 && (
              <div className="text-xs text-muted-foreground space-y-1">
                {refundInfo.refunds.map((rf) => (
                  <div key={rf.id}>
                    Заявка {formatCurrency(Number(rf.amount))} — {rf.status === "requested" ? "ожидает решения администратора" : rf.status === "completed" || rf.status === "processed" ? "возвращено" : rf.status === "rejected" ? "отклонена" : "исполняется"}
                  </div>
                ))}
              </div>
            )}
            {refundOpen && (
              <div className="space-y-2">
                <textarea
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="Причина возврата (обязательно, до 1000 символов)"
                  className="w-full min-h-[70px] rounded-md border border-input bg-background px-3 py-2 text-sm"
                  maxLength={1000}
                />
                <div className="flex gap-2">
                  <Button size="sm" onClick={submitRefundRequest} disabled={refundSending || !refundReason.trim()}>
                    {refundSending ? "Отправляем…" : "Отправить заявку"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setRefundOpen(false)}>
                    Отмена
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Действия */}
        <div className="flex flex-col sm:flex-row gap-2 pt-2">
          {paymentPending && !isDirectOrder && (
            <Button onClick={handlePay} disabled={paying} className="flex-1">
              {paying ? (
                <Loader2 className="h-4 w-4 mr-1 animate-spin" />
              ) : (
                <CreditCard className="h-4 w-4 mr-1" />
              )}
              {paying ? "Создаём платёж…" : "Оплатить"}
            </Button>
          )}
          <Button variant="outline" onClick={() => router.push("/dashboard")} className="flex-1">
            <PackageCheck className="h-4 w-4 mr-1" />
            Перейти к заказам
          </Button>
        </div>
      </Card>
    </div>
  );
}

export default function CheckoutSuccessPage() {
  return (
    <Suspense
      fallback={
        <div className="container mx-auto px-4 py-20 text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto text-muted-foreground" />
        </div>
      }
    >
      <CheckoutSuccessContent />
    </Suspense>
  );
}
