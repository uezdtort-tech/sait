"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";

type Controls = { platformEnabled: boolean; directBankEnabled: boolean; directOtherEnabled: boolean };

export function AdminPaymentControlsTab() {
  const [controls, setControls] = useState<Controls>({
    platformEnabled: true, directBankEnabled: false, directOtherEnabled: false,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/payment-controls", { credentials: "include", cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error("Не удалось загрузить настройки оплаты");
        return r.json();
      })
      .then((data) => { if (active) setControls(data); })
      .catch((e) => { if (active) toast.error(e instanceof Error ? e.message : "Ошибка загрузки"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const response = await fetch("/api/admin/payment-controls", {
        method: "PUT", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(controls),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Не удалось сохранить настройки");
      toast.success("Способы оплаты обновлены");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Ошибка сохранения");
    } finally { setSaving(false); }
  };

  const options: Array<{ key: keyof Controls; title: string; description: string }> = [
    { key: "platformEnabled", title: "Оплата через Conditera", description: "Платёжный шлюз платформы, webhook, учёт и эскроу по правилам площадки" },
    { key: "directBankEnabled", title: "Прямой банковский перевод кондитеру", description: "Покупатель переводит деньги напрямую по реквизитам кондитера; платформа не принимает и не удерживает эти средства" },
    { key: "directOtherEnabled", title: "Другие прямые способы расчёта", description: "Включает способы и инструкции, которые кондитер укажет в своём кабинете" },
  ];

  return (
    <Card className="p-5 space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Глобальные способы оплаты</h2>
        <p className="text-sm text-muted-foreground">Администратор задаёт доступность на всей площадке. Кондитер может отключить любой разрешённый способ в своём кабинете.</p>
      </div>
      {loading ? <p className="text-sm text-muted-foreground">Загрузка настроек…</p> : options.map((option) => (
        <label key={option.key} className="flex items-start gap-3 rounded-lg border p-3 cursor-pointer">
          <Checkbox checked={controls[option.key]} onCheckedChange={(checked) => setControls((v) => ({ ...v, [option.key]: checked === true }))} />
          <span className="space-y-1">
            <span className="block text-sm font-medium">{option.title}</span>
            <span className="block text-xs text-muted-foreground">{option.description}</span>
          </span>
        </label>
      ))}
      <div className="rounded-md border border-amber-300/60 bg-amber-50/50 p-3 text-xs text-amber-900">
        Прямой перевод не является эскроу Conditera. Отметка кондитера фиксирует его подтверждение, но не заменяет банковскую сверку.
      </div>
      <div className="flex justify-end">
        <Button onClick={save} disabled={loading || saving}>{saving ? "Сохранение…" : "Сохранить настройки оплаты"}</Button>
      </div>
    </Card>
  );
}
