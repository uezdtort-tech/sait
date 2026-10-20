"use client";
/**
 * use-customer-quotes.ts — запросы цен покупателя из конструктора торта
 * (Gate 20 B3: покупатель видит ответы кондитеров).
 *
 * Прежде разрыв был двусторонним: покупатель отправлял POST /api/quotes
 * (quote_requests), но UI читал только zustand-мок negotiations — ответ
 * кондитера (confectioner_quotes) нигде не показывался. Теперь:
 * GET /api/quotes?mode=my → свои запросы + предложения (с бизнес-именем
 * кондитера — обогащает сервер).
 *
 * Фолбэка НЕТ: ошибка API — честная ошибка, пусто — «Запросов пока нет».
 *
 * Единицы: estimated_price и total_price — КОПЕЙКИ (0023); UI — рубли.
 */
import { useQuery } from "@tanstack/react-query";
import { getSessionAuthHeaders } from "@/lib/api-client";
import { useAppStore } from "@/lib/store";

export interface CustomerQuoteResponse {
  id: string;
  /** confectioners.id (PK 'conf_…') */
  confectionerId: string;
  confectionerName: string;
  confectionerAvatar: string | null;
  /** рубли (total_price из БД — копейки) */
  totalPrice: number;
  prepDays: number | null;
  comment: string | null;
  /** pending | accepted | rejected | expired */
  status: string;
  createdAt: string;
}

export interface CustomerQuoteRequest {
  id: string;
  productLabel: string | null;
  city: string;
  /** рубли (estimated_price из БД — копейки) */
  budget: number;
  deliveryDate: string | null;
  status: string;
  createdAt: string;
  responses: CustomerQuoteResponse[];
}

interface ApiQuoteRow {
  id: string;
  product_type_label?: string | null;
  product_type?: string | null;
  city: string;
  estimated_price?: number | null;
  delivery_date?: string | null;
  status?: string;
  created_at?: string;
  confectioner_quotes?: Array<{
    id: string;
    confectioner_id: string;
    confectioner_name?: string | null;
    confectioner_avatar?: string | null;
    total_price?: number | null;
    prep_days?: number | null;
    comment?: string | null;
    status?: string;
    created_at?: string;
  }> | null;
}

/** Чистый маппер строки API → UI-модель (экспортирован для unit-тестов) */
export function mapCustomerQuoteRequest(raw: ApiQuoteRow): CustomerQuoteRequest {
  const responses: CustomerQuoteResponse[] = (raw.confectioner_quotes || []).map((q) => ({
    id: q.id,
    confectionerId: q.confectioner_id,
    confectionerName: q.confectioner_name || "Кондитер",
    confectionerAvatar: q.confectioner_avatar || null,
    totalPrice: Math.round((q.total_price || 0) / 100),
    prepDays: q.prep_days ?? null,
    comment: q.comment ?? null,
    status: q.status || "pending",
    createdAt: q.created_at || "",
  }));
  return {
    id: raw.id,
    productLabel: raw.product_type_label || raw.product_type || null,
    city: raw.city,
    budget: Math.round((raw.estimated_price || 0) / 100),
    deliveryDate: raw.delivery_date ?? null,
    status: raw.status || "sent",
    createdAt: raw.created_at || "",
    responses,
  };
}

async function fetchCustomerQuotes(): Promise<CustomerQuoteRequest[]> {
  const headers = await getSessionAuthHeaders();
  const res = await fetch("/api/quotes?mode=my", { headers, credentials: "include" });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error || `HTTP ${res.status}`);
  }
  const data = (await res.json()) as { quotes?: ApiQuoteRow[] };
  return (data.quotes || []).map(mapCustomerQuoteRequest);
}

/** Свои запросы цен + ответы кондитеров — БЕЗ мок-фолбэка */
export function useCustomerQuotes() {
  const user = useAppStore((s) => s.user);

  const query = useQuery<CustomerQuoteRequest[], Error>({
    queryKey: ["customer-quotes", user?.id ?? null],
    queryFn: fetchCustomerQuotes,
    staleTime: 30_000,
    retry: 1,
    enabled: !!user,
  });

  return {
    quotes: query.data ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: (query.error as Error | null) ?? null,
    refetch: () => void query.refetch(),
  };
}
