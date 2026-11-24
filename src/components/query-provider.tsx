"use client";

/**
 * QueryProvider — обёртка для @tanstack/react-query.
 *
 * Использование:
 *   import { QueryProvider } from "@/components/query-provider";
 *   <QueryProvider>{children}</QueryProvider>
 *
 * В layout.tsx оборачиваем всё приложение.
 * В дашбордах используем useQuery / useMutation для загрузки данных.
 */

import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000, // 30 секунд данные считаются свежими
      gcTime: 5 * 60 * 1000, // 5 минут кэш живёт после последнего использования
      // Z-hydration: queryFn выполняется только на клиенте. На сервере
      // относительные fetch-URL ("/api/...") невалидны в Node-fetch, серверный
      // рендер уходил в error/undefined, а клиент получал данные → hydration
      // mismatch (например, hero-рейтинг «—» vs «4.7 / 5.0»). Per-query
      // enabled (условные: !!user, Boolean(slug)) перекрывает этот дефолт.
      enabled: typeof window !== "undefined",
      retry: (failureCount: number, error: unknown) => {
        // Не ретраить 4xx (клиентские ошибки)
        if (error instanceof Error && "status" in error) {
          const status = (error as { status: number }).status;
          if (status >= 400 && status < 500) return false;
        }
        return failureCount < 3;
      },
      refetchOnWindowFocus: false, // не дёргать API при фокусе окна
    },
    mutations: {
      retry: 0, // мутации не ретраим (для предотвращения дублей заказов)
    },
  },
});

export function QueryProvider({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
