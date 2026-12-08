"use client";

/**
 * Вкладка «Платежи» кабинета кондитера.
 *
 * Маршрут Б (прямые платежи) + финансовые настройки:
 *   • банковские реквизиты (счёт/банк/БИК/получатель) — PUT /api/confectioner/payment-settings;
 *   • приём прямых платежей (acceptDirect) — ТОЛЬКО выключение; способ,
 *     отключённый админом глобально, включить нельзя (сервер + disabled UI);
 *   • инструкция покупателю;
 *   • журнал прямых платежей (GET /api/confectioner/direct-payments) с
 *     подтверждением получения (POST /api/orders/:id/direct-payment action=confirm).
 *
 * ВАЖНО: подтверждение кондитера — ЗАЯВЛЕНИЕ о получении денег, не банковская
 * сверка. Прямые платежи не попадают в эскроу/выплаты платформы.
 */
import * as React from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Loader2, Wallet, Landmark, ScrollText, ShieldCheck, Banknote } from "lucide-react";
import { toast } from "sonner";
import { csrfFetch, getSessionAuthHeaders } from "@/lib/api-client";
import { formatCurrency } from "@/lib/finance";

interface BankDetails {
  bankAccount: string | null;
  bankName: string | null;
  bankBik: string | null;
  recipientName: string | null;
}

interface DirectPaymentRow {
  id: string;
  orderId: string;
  orderNumber: string | null;
  orderStatus: string | null;
  orderTotal: number | null;
  amount: number;
  method: string;
  status: string;
  paymentPurpose: string;
  confirmedAt: string | null;
  claimedAt?: string | null;
  claimNote?: string | null;
  rejectedAt?: string | null;
  rejectReason?: string | null;
  createdAt?: string | null;
}

interface PaymentSettingsResponse {
  adminConfig: { yookassa: boolean; direct: boolean; bankTransfer: boolean };
  businessName: string;
  balance: number;
  totalEarnings: number;
  bankDetails: BankDetails;
  paymentSettings: { acceptDirect: boolean; directPaymentInstructions: string };
}

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  awaiting_payment: { label: "Ожидает перевода", className: "bg-amber-500/15 text-amber-800 border-amber-500/40" },
  payment_claimed: { label: "Покупатель отметил оплату", className: "bg-violet-500/15 text-violet-800 border-violet-500/40" },
  confirmed: { label: "Подтверждён", className: "bg-emerald-500/15 text-emerald-800 border-emerald-500/40" },
  disputed: { label: "Спор", className: "bg-red-500/15 text-red-800 border-red-500/40" },
  cancelled: { label: "Отменён", className: "bg-muted text-muted-foreground border-border" },
};

export function ConfectionerDirectPayments(): React.JSX.Element {
  const [loading, setLoading] = React.useState(true);
  const [settings, setSettings] = React.useState<PaymentSettingsResponse | null>(null);
  const [payments, setPayments] = React.useState<DirectPaymentRow[]>([]);

  // Форма реквизитов
  const [bankAccount, setBankAccount] = React.useState("");
  const [bankName, setBankName] = React.useState("");
  const [bankBik, setBankBik] = React.useState("");
  const [recipientName, setRecipientName] = React.useState("");
  const [instructions, setInstructions] = React.useState("");
  const [acceptDirect, setAcceptDirect] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [confirmingId, setConfirmingId] = React.useState<string | null>(null);
  // Этап 1: отклонение отметки покупателя «Я оплатил» (расхождение статусов)
  const [rejectingId, setRejectingId] = React.useState<string | null>(null);
  const [rejectReason, setRejectReason] = React.useState("");
  // Маршрут А: заявка на выплату из баланса платформы
  const [payoutOpen, setPayoutOpen] = React.useState(false);
  const [payoutAmount, setPayoutAmount] = React.useState("");
  const [payoutMethod, setPayoutMethod] = React.useState<"card" | "sbp" | "bank_account">("card");
  const [payoutBankDetails, setPayoutBankDetails] = React.useState("");
  const [payoutTotp, setPayoutTotp] = React.useState("");
  const [payoutTfaRequired, setPayoutTfaRequired] = React.useState(false);
  const [requestingPayout, setRequestingPayout] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getSessionAuthHeaders();
      const [settingsRes, paymentsRes] = await Promise.all([
        csrfFetch("/api/confectioner/payment-settings", { headers }),
        csrfFetch("/api/confectioner/direct-payments", { headers }),
      ]);
      if (settingsRes.ok) {
        const data = (await settingsRes.json()) as PaymentSettingsResponse;
        setSettings(data);
        setBankAccount(data.bankDetails.bankAccount ?? "");
        setBankName(data.bankDetails.bankName ?? "");
        setBankBik(data.bankDetails.bankBik ?? "");
        setRecipientName(data.bankDetails.recipientName ?? "");
        setInstructions(data.paymentSettings.directPaymentInstructions ?? "");
        setAcceptDirect(data.paymentSettings.acceptDirect);
      }
      if (paymentsRes.ok) {
        const data = (await paymentsRes.json()) as { payments: DirectPaymentRow[] };
        setPayments(data.payments ?? []);
      }
    } catch {
      toast.error("Не удалось загрузить данные платежей");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  async function saveSettings() {
    if (saving) return;
    setSaving(true);
    try {
      const headers = await getSessionAuthHeaders();
      const res = await csrfFetch("/api/confectioner/payment-settings", {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          bankDetails: {
            bankAccount: bankAccount.trim() || undefined,
            bankName: bankName.trim() || undefined,
            bankBik: bankBik.trim() || undefined,
            recipientName: recipientName.trim() || undefined,
          },
          paymentSettings: {
            acceptDirect,
            directPaymentInstructions: instructions.trim(),
          },
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; warnings?: string[]; error?: string }
        | null;
      if (res.ok && data?.ok) {
        toast.success("Настройки оплаты сохранены");
        for (const w of data.warnings ?? []) toast.warning(w);
        await load();
      } else {
        toast.error("Не удалось сохранить настройки", {
          description: data?.error,
        });
      }
    } catch {
      toast.error("Ошибка сети — попробуйте ещё раз");
    } finally {
      setSaving(false);
    }
  }

  async function requestPayout() {
    if (requestingPayout) return;
    const amount = Number(payoutAmount);
    if (!Number.isInteger(amount) || amount <= 0) {
      toast.error("Укажите целую сумму выплаты в рублях");
      return;
    }
    setRequestingPayout(true);
    try {
      const headers = await getSessionAuthHeaders();
      const res = await csrfFetch("/api/payouts/request", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          amount,
          method: payoutMethod,
          bankDetails: payoutBankDetails.trim()
            ? { destination: payoutBankDetails.trim() }
            : undefined,
          ...(payoutTfaRequired && payoutTotp.trim() ? { totpCode: payoutTotp.trim() } : {}),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        tfaRequired?: boolean;
      } | null;
      if (res.status === 403 && data?.tfaRequired) {
        setPayoutTfaRequired(true);
        toast.warning("Введите код 2FA для подтверждения выплаты");
        return;
      }
      if (res.ok) {
        toast.success("Заявка на выплату создана — ждите решения администратора");
        setPayoutOpen(false);
        setPayoutAmount("");
        setPayoutTotp("");
        setPayoutTfaRequired(false);
        await load();
      } else {
        toast.error("Не удалось создать заявку", { description: data?.error });
      }
    } catch {
      toast.error("Ошибка сети — попробуйте ещё раз");
    } finally {
      setRequestingPayout(false);
    }
  }

  async function confirmPayment(orderId: string) {
    if (confirmingId) return;
    setConfirmingId(orderId);
    try {
      const headers = await getSessionAuthHeaders();
      const res = await csrfFetch(
        `/api/orders/${encodeURIComponent(orderId)}/direct-payment`,
        {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ action: "confirm" }),
        }
      );
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; alreadyConfirmed?: boolean; error?: string }
        | null;
      if (res.ok && data?.ok) {
        toast.success(
          data.alreadyConfirmed
            ? "Платёж уже подтверждён ранее"
            : "Получение платежа подтверждено (заявление кондитера)"
        );
        await load();
      } else {
        toast.error("Не удалось подтвердить платёж", { description: data?.error });
      }
    } catch {
      toast.error("Ошибка сети — попробуйте ещё раз");
    } finally {
      setConfirmingId(null);
    }
  }

  // Этап 1: кондитер не подтвердил получение (расхождение статусов) —
  // отметка покупателя отклоняется, заказ ОСТАЁТСЯ на согласовании
  // (не объявляется оплаченным и не отменяется).
  async function rejectClaim(orderId: string) {
    if (rejectingId) return;
    setRejectingId(orderId);
    try {
      const headers = await getSessionAuthHeaders();
      const res = await csrfFetch(
        `/api/orders/${encodeURIComponent(orderId)}/direct-payment`,
        {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ action: "reject_claim", reason: rejectReason.trim() || undefined }),
        }
      );
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; status?: string; error?: string }
        | null;
      if (res.ok && data?.ok) {
        toast.success("Отметка отклонена — заказ остаётся на согласовании до получения денег");
        setRejectingId(null);
        setRejectReason("");
        await load();
      } else {
        toast.error("Не удалось отклонить отметку", { description: data?.error });
      }
    } catch {
      toast.error("Ошибка сети — попробуйте ещё раз");
    } finally {
      setRejectingId(null);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4 p-1">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const adminDirectDisabled =
    !settings?.adminConfig.direct || !settings?.adminConfig.bankTransfer;

  return (
    <div className="space-y-4 p-1">
      <div className="flex items-center gap-2">
        <Wallet className="h-5 w-5 text-primary" aria-hidden="true" />
        <h1 className="font-display text-xl font-bold">Платежи и финансы</h1>
      </div>

      {/* ===== Маршрут А: баланс платформы (эскроу) и выплаты ===== */}
      <Card className="p-4 sm:p-6 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Banknote className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <h2 className="text-sm font-semibold">Баланс платформы (оплата через Conditera)</h2>
          </div>
          <div className="text-right">
            <div className="text-xl font-bold tnum">{formatCurrency(settings?.balance ?? 0)}</div>
            <div className="text-xs text-muted-foreground">
              всего заработано: <span className="tnum">{formatCurrency(settings?.totalEarnings ?? 0)}</span>
            </div>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Сюда попадают деньги заказов, оплаченных через платформу (маршрут А): после 24-часового
          эскроу средства поступают на баланс за вычетом комиссии тарифа. Заказы с прямым переводом
          (маршрут Б ниже) на балансе не отражаются — эти деньги идут мимо платформы.
        </p>
        {!payoutOpen ? (
          <Button size="sm" onClick={() => setPayoutOpen(true)} disabled={(settings?.balance ?? 0) <= 0}>
            Запросить выплату
          </Button>
        ) : (
          <div className="space-y-3 rounded-lg border p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="payout-amount" className="text-xs font-medium">Сумма (целые рубли, ≤ {formatCurrency(settings?.balance ?? 0)})</label>
                <input
                  id="payout-amount"
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(e.target.value.replace(/\D/g, ""))}
                  placeholder="1000"
                  inputMode="numeric"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="payout-method" className="text-xs font-medium">Способ</label>
                <select
                  id="payout-method"
                  value={payoutMethod}
                  onChange={(e) => setPayoutMethod(e.target.value as "card" | "sbp" | "bank_account")}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="card">Карта</option>
                  <option value="sbp">СБП</option>
                  <option value="bank_account">Банковский счёт</option>
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="payout-bank" className="text-xs font-medium">Реквизиты для выплаты (карта/счёт)</label>
              <input
                id="payout-bank"
                value={payoutBankDetails}
                onChange={(e) => setPayoutBankDetails(e.target.value)}
                placeholder={bankAccount ? `счёт ${bankAccount.slice(-4)} — можно оставить пустым, подставим реквизиты` : "40817810... или номер карты"}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
            {payoutTfaRequired && (
              <div className="space-y-1.5">
                <label htmlFor="payout-totp" className="text-xs font-medium">Код 2FA (TOTP)</label>
                <input
                  id="payout-totp"
                  value={payoutTotp}
                  onChange={(e) => setPayoutTotp(e.target.value)}
                  placeholder="6-значный код приложения"
                  inputMode="numeric"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
            )}
            <div className="flex gap-2">
              <Button size="sm" onClick={requestPayout} disabled={requestingPayout || !payoutAmount.trim()}>
                {requestingPayout ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}
                {requestingPayout ? "Отправляем…" : "Отправить заявку"}
              </Button>
              <Button size="sm" variant="outline" onClick={() => { setPayoutOpen(false); setPayoutTfaRequired(false); }}>
                Отмена
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* ===== Банковские реквизиты (для прямых платежей) ===== */}
      <Card className="p-4 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Landmark className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-sm font-semibold">Банковские реквизиты для прямых платежей</h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="dp-recipient">Получатель</Label>
            <Input
              id="dp-recipient"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              placeholder="ИП Иванова А.А."
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dp-bank">Банк</Label>
            <Input
              id="dp-bank"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              placeholder="Т-Банк"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dp-account">Номер счёта (20 цифр)</Label>
            <Input
              id="dp-account"
              value={bankAccount}
              onChange={(e) => setBankAccount(e.target.value.replace(/[^\d\s]/g, ""))}
              placeholder="40817810..."
              inputMode="numeric"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dp-bik">БИК (9 цифр)</Label>
            <Input
              id="dp-bik"
              value={bankBik}
              onChange={(e) => setBankBik(e.target.value.replace(/\D/g, ""))}
              placeholder="044525974"
              inputMode="numeric"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="dp-instructions">Инструкция покупателю (необязательно)</Label>
          <textarea
            id="dp-instructions"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Например: переводы принимаем до 20:00; после оплаты напишите в чат заказа"
            className="w-full min-h-[70px] rounded-md border border-input bg-background px-3 py-2 text-sm"
            maxLength={500}
          />
          <p className="text-xs text-muted-foreground">{instructions.length}/500</p>
        </div>
        <Separator />
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">Принимать прямые платежи (банковский перевод)</span>
            </div>
            <p className="text-xs text-muted-foreground max-w-md">
              Покупатель переводит деньги вам напрямую, мимо платформы. Подтверждение получения —
              ваше заявление, это не банковская сверка. Такие заказы не попадают в эскроу и выплаты
              платформы.
            </p>
            {adminDirectDisabled && (
              <p className="text-xs text-red-700">
                Администратор временно отключил прямые платежи — включить нельзя.
              </p>
            )}
          </div>
          <Switch
            checked={acceptDirect && !adminDirectDisabled}
            disabled={adminDirectDisabled}
            onCheckedChange={(v) => setAcceptDirect(v)}
            aria-label="Принимать прямые платежи"
          />
        </div>
        <div className="flex justify-end">
          <Button onClick={saveSettings} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}
            {saving ? "Сохраняем…" : "Сохранить настройки"}
          </Button>
        </div>
      </Card>

      {/* ===== Журнал прямых платежей ===== */}
      <Card className="p-4 sm:p-6 space-y-3">
        <div className="flex items-center gap-2">
          <ScrollText className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-sm font-semibold">Журнал прямых платежей</h2>
        </div>
        <div className="flex items-start gap-2 rounded-md bg-muted/50 p-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-muted-foreground mt-0.5" aria-hidden="true" />
          <p className="text-xs text-muted-foreground">
            Подтверждение фиксирует ваше заявление о получении денег покупателем. Проверяйте
            поступление в своём банке до подтверждения.
          </p>
        </div>
        {payments.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4 text-center">
            Прямых платежей пока нет. Они появятся, когда покупатель выберет «Прямой перевод
            кондитеру» при оформлении заказа.
          </p>
        ) : (
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {payments.map((p) => {
              const badge = STATUS_BADGE[p.status] ?? {
                label: p.status,
                className: "bg-muted text-muted-foreground border-border",
              };
              return (
                <div
                  key={p.id}
                  className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-sm">{p.orderNumber || "заказ"}</span>
                      <Badge variant="outline" className={`text-xs ${badge.className}`}>
                        {badge.label}
                      </Badge>
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      Сумма: <span className="tnum">{formatCurrency(Number(p.amount))}</span>
                      {p.orderTotal != null && (
                        <> · Заказ: <span className="tnum">{formatCurrency(Number(p.orderTotal))}</span></>
                      )}
                      {p.confirmedAt ? ` · подтверждён ${new Date(p.confirmedAt).toLocaleString("ru-RU")}` : ""}
                    </div>
                    {/* Этап 1: заявление покупателя об оплате (не банковская сверка) */}
                    {p.status === "payment_claimed" && p.claimedAt && (
                      <div className="text-xs text-violet-800 mt-0.5">
                        Покупатель отметил оплату {new Date(p.claimedAt).toLocaleString("ru-RU")}
                        {p.claimNote ? ` · «${p.claimNote}»` : ""}
                      </div>
                    )}
                    {p.status === "awaiting_payment" && p.rejectedAt && (
                      <div className="text-xs text-muted-foreground mt-0.5">
                        Последнее отклонение: {new Date(p.rejectedAt).toLocaleString("ru-RU")}
                        {p.rejectReason ? ` · ${p.rejectReason}` : ""}
                      </div>
                    )}
                    <div className="text-xs text-muted-foreground mt-0.5 truncate">
                      Назначение: {p.paymentPurpose}
                    </div>
                  </div>
                  {p.status === "awaiting_payment" && (
                    <Button
                      size="sm"
                      onClick={() => confirmPayment(p.orderId)}
                      disabled={confirmingId === p.orderId || rejectingId === p.orderId}
                      className="min-h-[44px] shrink-0"
                    >
                      {confirmingId === p.orderId ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : null}
                      {confirmingId === p.orderId ? "Подтверждаем…" : "Подтвердить получение"}
                    </Button>
                  )}
                  {p.status === "payment_claimed" && (
                    <div className="shrink-0 space-y-1.5 sm:w-56">
                      <Button
                        size="sm"
                        onClick={() => confirmPayment(p.orderId)}
                        disabled={confirmingId === p.orderId || rejectingId === p.orderId}
                        className="w-full min-h-[44px]"
                      >
                        {confirmingId === p.orderId ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : null}
                        {confirmingId === p.orderId ? "Подтверждаем…" : "Подтвердить получение"}
                      </Button>
                      {rejectingId === p.orderId ? (
                        <div className="space-y-1.5">
                          <input
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            placeholder="Причина отклонения (необязательно)"
                            className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-xs"
                            maxLength={500}
                            aria-label="Причина отклонения отметки об оплате"
                          />
                          <div className="flex gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => rejectClaim(p.orderId)}
                              className="flex-1 min-h-[36px]"
                            >
                              Отклонить отметку
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setRejectingId(null);
                                setRejectReason("");
                              }}
                              className="min-h-[36px]"
                            >
                              Отмена
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setRejectingId(p.orderId)}
                          disabled={confirmingId === p.orderId}
                          className="w-full min-h-[44px]"
                        >
                          Деньги не получены
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
