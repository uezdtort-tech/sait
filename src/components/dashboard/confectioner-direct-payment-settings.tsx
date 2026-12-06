"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

type Preferences = {
  platformEnabled: boolean;
  directBankEnabled: boolean;
  directOtherEnabled: boolean;
  bankRecipient: string;
  bankName: string;
  bankAccount: string;
  bankBik: string;
  bankInn: string;
  paymentInstructions: string;
};

const empty: Preferences = {
  platformEnabled: true, directBankEnabled: false, directOtherEnabled: false,
  bankRecipient: "", bankName: "", bankAccount: "", bankBik: "", bankInn: "", paymentInstructions: "",
};

export function ConfectionerDirectPaymentSettings() {
  const [value, setValue] = useState<Preferences>(empty);
  const [controls, setControls] = useState({ platform: true, bankTransfer: false, directOther: false });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [directPayments, setDirectPayments] = useState<Array<{ id: string; order_id: string; amount: number; method: string; status: string; created_at: string }>>([]);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/confectioner/payment-preferences", { credentials: "include", cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error("Не удалось загрузить способы оплаты");
        return r.json();
      })
      .then((data) => {
        if (!active) return;
        const p = data.preferences ?? {};
        setValue({
          platformEnabled: p.platform_enabled !== false,
          directBankEnabled: p.direct_bank_enabled === true,
          directOtherEnabled: p.direct_other_enabled === true,
          bankRecipient: p.bank_recipient ?? "",
          bankName: p.bank_name ?? "",
          bankAccount: p.bank_account ?? "",
          bankBik: p.bank_bik ?? "",
          bankInn: p.bank_inn ?? "",
          paymentInstructions: p.payment_instructions ?? "",
        });
        setControls(data.controls ?? { platform: true, bankTransfer: false, directOther: false });
      })
      .catch((e) => { if (active) toast.error(e instanceof Error ? e.message : "Ошибка загрузки"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const load = () => fetch("/api/confectioner/direct-payments", { credentials: "include", cache: "no-store" })
      .then(async (r) => { if (!r.ok) throw new Error("Не удалось загрузить прямые оплаты"); return r.json(); })
      .then((data) => { if (active) setDirectPayments(data.payments ?? []); })
      .catch(() => { if (active) setDirectPayments([]); });
    void load();
    return () => { active = false; };
  }, []);

  const confirmReceipt = async (id: string) => {
    setConfirmingId(id);
    try {
      const response = await fetch(`/api/confectioner/direct-payments/${id}/confirm`, {
        method: "POST", credentials: "include",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Не удалось подтвердить получение");
      setDirectPayments((items) => items.map((item) => item.id === id ? { ...item, status: "confirmed_by_confectioner" } : item));
      toast.success("Получение оплаты зафиксировано");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Ошибка подтверждения");
    } finally { setConfirmingId(null); }
  };

  const set = <K extends keyof Preferences,>(key: K, next: Preferences[K]) =>
    setValue((v) => ({ ...v, [key]: next }));

  const save = async () => {
    setSaving(true);
    try {
      const response = await fetch("/api/confectioner/payment-preferences", {
        method: "PUT", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(value),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Не удалось сохранить настройки");
      toast.success("Способы оплаты сохранены");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Ошибка сохранения");
    } finally { setSaving(false); }
  };

  return (
    <Card className="p-5 space-y-4">
      <div>
        <h3 className="font-semibold">Как покупатели могут вам платить</h3>
        <p className="text-sm text-muted-foreground">Выберите разрешённые площадкой способы. Прямые расчёты проходят между покупателем и вами, вне платёжного контура Conditera.</p>
      </div>
      <label className="flex items-start gap-3">
        <Checkbox checked={value.platformEnabled && controls.platform} disabled={!controls.platform || loading} onCheckedChange={(v) => set("platformEnabled", v === true)} />
        <span><span className="block text-sm font-medium">Через Conditera</span><span className="block text-xs text-muted-foreground">Онлайн-оплата через платёжный сервис платформы</span></span>
      </label>
      <label className="flex items-start gap-3">
        <Checkbox checked={value.directBankEnabled && controls.bankTransfer} disabled={!controls.bankTransfer || loading} onCheckedChange={(v) => set("directBankEnabled", v === true)} />
        <span><span className="block text-sm font-medium">Напрямую на банковский счёт</span><span className="block text-xs text-muted-foreground">{controls.bankTransfer ? "Покупатель переводит деньги по вашим реквизитам" : "Способ отключён администратором площадки"}</span></span>
      </label>
      {value.directBankEnabled && controls.bankTransfer && (
        <div className="grid gap-3 sm:grid-cols-2 rounded-lg border p-4">
          <div className="space-y-1"><Label>Получатель</Label><Input value={value.bankRecipient} onChange={(e) => set("bankRecipient", e.target.value)} maxLength={160} /></div>
          <div className="space-y-1"><Label>Банк</Label><Input value={value.bankName} onChange={(e) => set("bankName", e.target.value)} maxLength={160} /></div>
          <div className="space-y-1"><Label>Расчётный счёт</Label><Input value={value.bankAccount} onChange={(e) => set("bankAccount", e.target.value.replace(/\D/g, "").slice(0, 34))} inputMode="numeric" /></div>
          <div className="space-y-1"><Label>БИК</Label><Input value={value.bankBik} onChange={(e) => set("bankBik", e.target.value.replace(/\D/g, "").slice(0, 9))} inputMode="numeric" /></div>
          <div className="space-y-1"><Label>ИНН</Label><Input value={value.bankInn} onChange={(e) => set("bankInn", e.target.value.replace(/\D/g, "").slice(0, 12))} inputMode="numeric" /></div>
          <div className="space-y-1 sm:col-span-2"><Label>Инструкция покупателю</Label><Textarea value={value.paymentInstructions} onChange={(e) => set("paymentInstructions", e.target.value)} maxLength={1500} placeholder="Укажите назначение платежа и важные условия" /></div>
        </div>
      )}
      <label className="flex items-start gap-3">
        <Checkbox checked={value.directOtherEnabled && controls.directOther} disabled={!controls.directOther || loading} onCheckedChange={(v) => set("directOtherEnabled", v === true)} />
        <span><span className="block text-sm font-medium">Другие прямые способы</span><span className="block text-xs text-muted-foreground">{controls.directOther ? "Настроенные вами способы расчёта" : "Способ отключён администратором площадки"}</span></span>
      </label>
      <div className="space-y-3">
        <h4 className="text-sm font-semibold">Прямые оплаты покупателей</h4>
        {directPayments.length === 0 ? <p className="text-xs text-muted-foreground">Пока нет прямых оплат.</p> : directPayments.map((payment) => (
          <div key={payment.id} className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm">
              <p className="font-medium">Заказ {payment.order_id.slice(0, 8)} · {Number(payment.amount).toLocaleString("ru-RU")} ₽</p>
              <p className="text-xs text-muted-foreground">{payment.method === "bank_transfer" ? "Банковский перевод" : "Прямой расчёт"} · {payment.status === "awaiting_confectioner" ? "Ожидает подтверждения" : "Получение подтверждено"}</p>
            </div>
            {payment.status === "awaiting_confectioner" && <Button size="sm" onClick={() => confirmReceipt(payment.id)} disabled={confirmingId === payment.id}>{confirmingId === payment.id ? "Подтверждение…" : "Подтвердить получение"}</Button>}
          </div>
        ))}
      </div>
      <div className="rounded-md border border-amber-300/60 bg-amber-50/50 p-3 text-xs text-amber-900">Подтверждение получения денег в кабинете — ваше заявление, а не автоматическое подтверждение банка. Прямые платежи не удерживаются на эскроу Conditera.</div>
      <div className="flex justify-end"><Button onClick={save} disabled={loading || saving}>{saving ? "Сохранение…" : "Сохранить способы оплаты"}</Button></div>
    </Card>
  );
}
