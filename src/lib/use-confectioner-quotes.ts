"use client";
/**
 * use-confectioner-quotes.ts — реальный конвейер запросов цен для кондитера
 * (Gate 20 B3).
 *
 * Прежде вкладка «Заявки» читала таблицу inquiries, которую больше никто
 * не пишет (писатель useSubmitInquiry мёртв — UI шлёт POST /api/quotes →
 * quote_requests), и молча падала в zustand-мок-фолбэк
 * (MOCK_CONSTRUCTOR_INQUIRIES). Теперь: GET /api/quotes?mode=confectioner,
 * действия через POST /api/quotes/[id]/respond (action quote/decline).
 *
 * Фолбэка НЕТ: ошибка API — честная ошибка (isError), пустой список —
 * честное «Пока нет заявок».
 *
 * Единицы: quote_requests.estimated_price и confectioner_quotes.total_price —
 * КОПЕЙКИ (миграция 0023); UI оперирует рублями — конвертация здесь.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSessionAuthHeaders, getCsrfToken } from "@/lib/api-client";
import { useAppStore } from "@/lib/store";

export interface ConfectionerQuoteItem {
  id: string;
  totalPriceRub: number;
  status: string;
  comment: string | null;
  createdAt: string;
}

export interface ConfectionerQuoteRequest {
  id: string;
  customerName: string;
  productLabel: string | null;
  base: string | null;
  filling: string | null;
  coating: string | null;
  shape: string | null;
  servings: number | null;
  quantity: number | null;
  tiers: number | null;
  city: string;
  /** рубли (estimated_price из БД — копейки) */
  budget: number;
  deliveryDate: string | null;
  comment: string | null;
  status: string;
  createdAt: string;
  discountRequested: boolean;
  discountPercent: number;
  /** ответ ЭТОГО кондитера (null = заявка новая, ждёт реакции) */
  myQuote: ConfectionerQuoteItem | null;
}

interface ApiMyQuote {
  id: string;
  total_price: number | null;
  status: string;
  comment: string | null;
  created_at: string;
}

interface ApiQuoteRequest {
  id: string;
  customer_name?: string | null;
  product_type_label?: string | null;
  product_type?: string | null;
  base?: string | null;
  filling?: string | null;
  coating?: string | null;
  shape?: string | null;
  servings?: number | null;
  quantity?: number | null;
  tiers?: number | null;
  city: string;
  estimated_price?: number | null;
  delivery_date?: string | null;
  comment?: string | null;
  status?: string;
  created_at?: string;
  discount_requested?: boolean;
  discount_percent?: number;
  my_quote?: ApiMyQuote | null;
}

/** Чистый маппер строки API → UI-модель (экспортирован для unit-тестов) */
export function mapApiQuoteRequest(raw: ApiQuoteRequest): ConfectionerQuoteRequest {
  const myQuote = raw.my_quote
    ? {
        id: raw.my_quote.id,
        totalPriceRub: Math.round((raw.my_quote.total_price || 0) / 100),
        status: raw.my_quote.status,
        comment: raw.my_quote.comment ?? null,
        createdAt: raw.my_quote.created_at || "",
      }
    : null;
  return {
    id: raw.id,
    customerName: raw.customer_name || "",
    productLabel: raw.product_type_label || raw.product_type || null,
    base: raw.base ?? null,
    filling: raw.filling ?? null,
    coating: raw.coating ?? null,
    shape: raw.shape ?? null,
    servings: raw.servings ?? null,
    quantity: raw.quantity ?? null,
    tiers: raw.tiers ?? null,
    city: raw.city,
    budget: Math.round((raw.estimated_price || 0) / 100),
    deliveryDate: raw.delivery_date ?? null,
    comment: raw.comment ?? null,
    status: raw.status || "sent",
    createdAt: raw.created_at || "",
    discountRequested: Boolean(raw.discount_requested),
    discountPercent: raw.discount_percent || 0,
    myQuote,
  };
}

async function fetchConfectionerQuotes(): Promise<ConfectionerQuoteRequest[]> {
  const headers = await getSessionAuthHeaders();
  const res = await fetch("/api/quotes?mode=confectioner", { headers, credentials: "include" });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error || `HTTP ${res.status}`);
  }
  const data = (await res.json()) as { quotes?: ApiQuoteRequest[] };
  return (data.quotes || []).map(mapApiQuoteRequest);
}

/** Реальные заявки (запросы цен) для кондитера — БЕЗ мок-фолбэка */
export function useConfectionerQuotes() {
  const user = useAppStore((s) => s.user);

  const query = useQuery<ConfectionerQuoteRequest[], Error>({
    queryKey: ["confectioner-quotes", user?.id ?? null],
    queryFn: fetchConfectionerQuotes,
    staleTime: 30_000,
    retry: 1,
    enabled: !!user,
  });

  const quotes = query.data ?? [];
  const newCount = quotes.filter((q) => !q.myQuote).length;

  return {
    quotes,
    newCount,
    isLoading: query.isLoading,
    isError: query.isError,
    error: (query.error as Error | null) ?? null,
    refetch: () => void query.refetch(),
  };
}

export interface RespondInput {
  quoteRequestId: string;
  action: "quote" | "decline";
  /** рубли → копейки на границе (только action=quote) */
  priceRub?: number;
  comment?: string;
  prepDays?: number;
}

/** Ответ кондитера: quote (предложение) или decline (отказ) */
export function useRespondToQuoteRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: RespondInput) => {
      const headers = await getSessionAuthHeaders(await getCsrfToken());
      const body: Record<string, unknown> = {
        action: input.action,
        comment: input.comment,
      };
      if (input.action === "quote") {
        body.base_cost = Math.round((input.priceRub ?? 0) * 100);
        if (input.prepDays) body.prep_days = input.prepDays;
      }
      const res = await fetch(`/api/quotes/${input.quoteRequestId}/respond`, {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["confectioner-quotes"] });
    },
  });
}
