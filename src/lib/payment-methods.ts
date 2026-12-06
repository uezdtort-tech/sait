/**
 * Глобальные настройки способов оплаты (маршруты А и Б) + утилиты прямых платежей.
 *
 * Источник истины: site_settings (ключи payments_*), история — payment_settings_history.
 * Кэш в памяти процесса 15с — админ-переключение применяется почти мгновенно,
 * но не создаёт нагрузки на БД при каждом чекауте.
 */
import { supabaseAdmin } from "@/lib/supabase/admin";

export interface PaymentMethodsConfig {
  /** Маршрут А: оплата через платформу (YooKassa) */
  yookassa: boolean;
  /** Маршрут Б: прямые платежи кондитеру (вне контура платформы) */
  direct: boolean;
  /** Маршрут Б → банковский перевод (конкретный прямой способ) */
  bankTransfer: boolean;
}

export const PAYMENT_SETTINGS_KEYS = {
  yookassa: "payments_yookassa_enabled",
  direct: "payments_direct_enabled",
  bankTransfer: "payments_bank_transfer_enabled",
} as const;

const DEFAULT_CONFIG: PaymentMethodsConfig = {
  yookassa: true,
  direct: true,
  bankTransfer: true,
};

interface CacheEntry {
  value: PaymentMethodsConfig;
  expiresAt: number;
}

let cache: CacheEntry | null = null;
const CACHE_TTL_MS = 15_000;

function parseFlag(raw: string | undefined | null, fallback: boolean): boolean {
  if (raw === null || raw === undefined) return fallback;
  const v = raw.trim().toLowerCase();
  if (v === "true" || v === "1" || v === "yes") return true;
  if (v === "false" || v === "0" || v === "no") return false;
  return fallback;
}

export async function getPaymentMethodsConfig(force = false): Promise<PaymentMethodsConfig> {
  if (!force && cache && cache.expiresAt > Date.now()) return cache.value;

  const config: PaymentMethodsConfig = { ...DEFAULT_CONFIG };
  try {
    const { data, error } = await supabaseAdmin
      .from("site_settings")
      .select("key, value")
      .in("key", Object.values(PAYMENT_SETTINGS_KEYS));

    if (!error && Array.isArray(data)) {
      for (const row of data as { key: string; value: string }[]) {
        if (row.key === PAYMENT_SETTINGS_KEYS.yookassa)
          config.yookassa = parseFlag(row.value, DEFAULT_CONFIG.yookassa);
        if (row.key === PAYMENT_SETTINGS_KEYS.direct)
          config.direct = parseFlag(row.value, DEFAULT_CONFIG.direct);
        if (row.key === PAYMENT_SETTINGS_KEYS.bankTransfer)
          config.bankTransfer = parseFlag(row.value, DEFAULT_CONFIG.bankTransfer);
      }
    }
  } catch {
    // Fail-open к дефолтам НЕ допускаем для прямых платежей: если БД недоступна,
    // возвращаем консервативный конфиг (только YooKassa), чтобы чекаут не упал.
    return { yookassa: DEFAULT_CONFIG.yookassa, direct: false, bankTransfer: false };
  }

  cache = { value: config, expiresAt: Date.now() + CACHE_TTL_MS };
  return config;
}

export function invalidatePaymentMethodsCache(): void {
  cache = null;
}

/** Записывает новый конфиг (upsert трёх ключей) + строку истории изменений. */
export async function setPaymentMethodsConfig(
  next: PaymentMethodsConfig,
  changedBy: string | null
): Promise<{ error: string | null }> {
  const rows = [
    {
      key: PAYMENT_SETTINGS_KEYS.yookassa,
      value: String(next.yookassa),
      category: "payments",
      updatedAt: new Date().toISOString(),
      updatedBy: changedBy,
    },
    {
      key: PAYMENT_SETTINGS_KEYS.direct,
      value: String(next.direct),
      category: "payments",
      updatedAt: new Date().toISOString(),
      updatedBy: changedBy,
    },
    {
      key: PAYMENT_SETTINGS_KEYS.bankTransfer,
      value: String(next.bankTransfer),
      category: "payments",
      updatedAt: new Date().toISOString(),
      updatedBy: changedBy,
    },
  ];

  const nowIso = new Date().toISOString();
  // site_settings не имеет unique-констрейнта на "key" (PK = id TEXT) —
  // PostgREST upsert(onConflict) недоступен. Делаем update-или-insert по ключу.
  for (const row of rows) {
    const { data: existing } = await supabaseAdmin
      .from("site_settings")
      .select("id")
      .eq("key", row.key)
      .maybeSingle();
    if (existing && existing.id) {
      const { error: updError } = await supabaseAdmin
        .from("site_settings")
        .update({ value: row.value, category: "payments", updatedAt: nowIso, updatedBy: changedBy })
        .eq("id", existing.id);
      if (updError) {
        console.error("[payment-methods] update failed:", updError.message);
        return { error: "Не удалось сохранить настройки" };
      }
    } else {
      const { error: insError } = await supabaseAdmin
        .from("site_settings")
        .insert({
          id: crypto.randomUUID(),
          key: row.key,
          value: row.value,
          category: "payments",
          description: null,
          updatedAt: nowIso,
          updatedBy: changedBy,
        });
      if (insError) {
        console.error("[payment-methods] insert failed:", insError.message);
        return { error: "Не удалось сохранить настройки" };
      }
    }
  }

  const { error: historyError } = await supabaseAdmin
    .from("payment_settings_history")
    .insert({ changed_by: changedBy, changes: next });
  if (historyError) {
    // История не блокирует применение настроек, но логируем.
    console.error("[payment-methods] history insert failed:", historyError.message);
  }

  invalidatePaymentMethodsCache();
  return { error: null };
}

export async function getPaymentSettingsHistory(limit = 50) {
  const { data, error } = await supabaseAdmin
    .from("payment_settings_history")
    .select("id, changed_by, changes, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.error("[payment-methods] history read failed:", error.message);
    return [];
  }
  return data ?? [];
}

/**
 * Эффективная доступность прямого платежа для кондитера:
 * глобальный флаг админа И кондитер не отключил способ у себя.
 * Кондитер НЕ может включить способ, который админ отключил (config.direct=false
 * перекрывает любые настройки кондитера).
 */
export function isDirectPaymentAllowed(
  config: PaymentMethodsConfig,
  confectionerAcceptDirect: boolean | undefined
): boolean {
  if (!config.direct || !config.bankTransfer) return false;
  return confectionerAcceptDirect !== false; // undefined = не настраивал → разрешено
}

/** Формирует назначение платежа для банковского перевода покупателя. */
export function buildPaymentPurpose(orderNumber: string, businessName: string | null): string {
  const base = `Оплата заказа ${orderNumber} на маркетплейсе «Уездный кондитер»`;
  return businessName ? `${base} — ${businessName}` : base;
}

/** Маскировка банковского счёта для журналов (показываем последние 4). */
export function maskBankAccount(account: string | null | undefined): string | null {
  if (!account) return null;
  const clean = account.replace(/\s+/g, "");
  if (clean.length < 6) return "••••";
  return `${"•".repeat(Math.max(0, clean.length - 4))}${clean.slice(-4)}`;
}

export interface BankDestination {
  bankAccount: string | null;
  bankName: string | null;
  bankBik: string | null;
  recipientName: string | null;
}

/** Проверка, что реквизиты достаточно полные для приёма банковского перевода. */
export function hasCompleteBankDestination(d: BankDestination | null | undefined): boolean {
  if (!d) return false;
  return Boolean(
    d.bankAccount && d.bankAccount.replace(/\s+/g, "").length >= 16 && d.bankBik && d.bankName
  );
}
