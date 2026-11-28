/**
 * use-city.ts — клиентские хуки города (ТЗ «Город-селектор», §4.3).
 *
 *   • useCurrentCity() — текущий город + статусы + открытие селектора;
 *   • useDetectCity()  — цепочка автоопределения (ТЗ §3.2):
 *       Geolocation API → POST /api/geo/reverse
 *       → (отказ/ошибка) GET /api/geo/ip
 *       → (неудача) фолбэк-город (Москва);
 *     результат НЕ сохраняется сам — показывается баннер подтверждения;
 *   • useChangeCity()  — ручная смена города + тосты.
 *
 * Все вызовы API в контракте владельца: { data, meta?, error? }.
 */
"use client";

import { useCallback, useRef } from "react";
import { toast } from "sonner";
import { useCityStore } from "@/lib/city-store";
import { FALLBACK_CITY, type CityRef } from "@/lib/cities";
import type { City } from "@/types/city";

// ---------------------------------------------------------------------------
// useCurrentCity
// ---------------------------------------------------------------------------
export interface CurrentCity {
  city: City | null;
  cityName: string | null;
  region: string | null;
  /** idle | detecting | confirm | ready */
  status: string;
  isReady: boolean;
  isDetecting: boolean;
  hasPending: boolean;
  recentCities: City[];
  selectorOpen: boolean;
  openSelector: () => void;
  closeSelector: () => void;
}

export function useCurrentCity(): CurrentCity {
  const city = useCityStore((s) => s.city);
  const status = useCityStore((s) => s.status);
  const recentCities = useCityStore((s) => s.recentCities);
  const selectorOpen = useCityStore((s) => s.selectorOpen);
  const pendingCity = useCityStore((s) => s.pendingCity);
  const setSelectorOpen = useCityStore((s) => s.setSelectorOpen);

  return {
    city,
    cityName: city?.name ?? null,
    region: city?.region ?? null,
    status,
    isReady: status === "ready" && !!city,
    isDetecting: status === "detecting",
    hasPending: !!pendingCity,
    recentCities,
    selectorOpen,
    openSelector: useCallback(() => setSelectorOpen(true), [setSelectorOpen]),
    closeSelector: useCallback(() => setSelectorOpen(false), [setSelectorOpen]),
  };
}

// ---------------------------------------------------------------------------
// Геолокация браузера (обёртка с таймаутом)
// ---------------------------------------------------------------------------
function getBrowserCoords(timeoutMs: number): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      reject(new Error("geolocation-unsupported"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => reject(new Error(`geolocation-denied:${err.code}`)),
      { timeout: timeoutMs, maximumAge: 5 * 60_000, enableHighAccuracy: false }
    );
  });
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T | null> {
  try {
    const resp = await fetch(url, init);
    if (!resp.ok) return null;
    return (await resp.json()) as T;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// useDetectCity — автоопределение (ТЗ §2.1, §3.2)
// ---------------------------------------------------------------------------
export interface DetectCity {
  /** Запустить цепочку определения (идемпотентно: пропускает, если город есть/идёт детекция). */
  detect: () => Promise<void>;
}

export function useDetectCity(): DetectCity {
  const running = useRef(false);

  const detect = useCallback(async (): Promise<void> => {
    const s = useCityStore.getState();
    if (s.city || running.current || s.status === "detecting") return;
    running.current = true;
    s.markDetectionDone();
    useCityStore.setState({ status: "detecting" });

    // Приоритет 1: Geolocation API → обратное геокодирование
    try {
      const { lat, lng } = await getBrowserCoords(6000);
      const resp = await fetchJson<{
        data?: { city?: City | null; nearest?: City & { distance?: number } | null };
      }>("/api/geo/reverse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ latitude: lat, longitude: lng }),
      });
      const city = resp?.data?.city ?? null;
      if (city) {
        useCityStore.getState().setPendingCity(
          { ...city, latitude: city.latitude ?? lat, longitude: city.longitude ?? lng },
          "geo"
        );
        running.current = false;
        return;
      }
      // 404 с nearest — предлагаем ближайший (ТЗ §5 «город не найден в базе»)
      const nearest = resp?.data?.nearest ?? null;
      if (nearest) {
        useCityStore.getState().setPendingCity(nearest, "geo");
        toast.info(`Ближайший город с кондитерами — ${nearest.name}`, {
          description: `Расстояние ≈ ${Math.round(nearest.distance ?? 0)} км`,
        });
        running.current = false;
        return;
      }
      // reverse недоступен — но координаты есть: попытка IP не нужна, всё равно
      // гео-канал отработал. Падаем в IP-канал для полноты цепочки.
    } catch {
      // Отказ в геолокации / отсутствие API — переходим к IP (ТЗ §5)
    }

    // Приоритет 2: IP-геолокация (серверная)
    const ipResp = await fetchJson<{
      data?: { city?: City | null; fallback?: { id: string; name: string; slug: string } | null };
      meta?: { detectedName?: string | null };
    }>("/api/geo/ip");
    if (ipResp?.data?.city) {
      useCityStore.getState().setPendingCity(ipResp.data.city, "ip");
      running.current = false;
      return;
    }

    // Приоритет 3: фолбэк (Москва) — также предлагаем через баннер
    const fallback = ipResp?.data?.fallback ?? FALLBACK_CITY;
    useCityStore.getState().setPendingCity(
      { ...FALLBACK_CITY, ...(fallback ? { id: fallback.id, slug: fallback.slug } : {}) },
      "ip"
    );
    running.current = false;
  }, []);

  return { detect };
}

// ---------------------------------------------------------------------------
// useChangeCity — ручной выбор (ТЗ §2.3)
// ---------------------------------------------------------------------------
export interface ChangeCity {
  changeCity: (city: CityRef) => void;
  confirmPending: () => void;
  declinePending: () => void;
}

export function useChangeCity(): ChangeCity {
  const changeCity = useCallback((city: CityRef) => {
    useCityStore.getState().applyCity(city, { source: "manual" });
    toast.success(`Город изменён на «${city.name}»`, {
      description: "Кондитеры, товары и доставка обновлены",
    });
  }, []);

  const confirmPending = useCallback(() => {
    const pending = useCityStore.getState().pendingCity;
    useCityStore.getState().confirmPendingCity();
    if (pending) {
      toast.success(`Город сохранён: ${pending.name}`, {
        description: "Показываем кондитеров и доставку для вашего города",
      });
    }
  }, []);

  const declinePending = useCallback(() => {
    useCityStore.getState().declinePendingCity();
  }, []);

  return { changeCity, confirmPending, declinePending };
}
