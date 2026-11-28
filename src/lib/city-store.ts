/**
 * city-store.ts — Zustand-стор города пользователя (ТЗ «Город-селектор», §4.3).
 *
 * Контракт хранения (ТЗ §3.3):
 *   - localStorage: zustand persist «conditera-city» (город + недавние + флаг
 *     завершённой детекции) — быстрый клиентский доступ.
 *   - cookie: три несекретных cookie `selected_city_id`, `selected_city_name`,
 *     `selected_city_slug` (httpOnly: false, path=/, max-age=1 год) — чтобы
 *     сервер тоже знал город при SSR и для будущих персонализаций.
 *
 * Живучесть выдачи (ТЗ §3.4): при смене города стор синхронизирует имя в
 * useAppStore.setUserCity() — на него уже завязаны страницы кондитеров, акций,
 * услуг и поиска. Смена города обновляет эти выдачи реактивно, без reload.
 *
 * Гидрация: город читается из cookie СИНХРОННО в инициализаторе стора, поэтому
 * первый клиентский рендер уже знает город (без вспышки плейсхолдера).
 * На сервере (SSR) document.cookie недоступен — там city=null, шапка рендерит
 * нейтральное состояние; расхождение текста гидрации гасится
 * suppressHydrationWarning в CitySelector (см. компонент).
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { useAppStore } from "@/lib/store";
import type { CityRef } from "@/lib/cities";

// ---------------------------------------------------------------------------
// Cookie-хелперы (ТЗ §3.3 — три ключа selected_city_*)
// ---------------------------------------------------------------------------
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 год
const COOKIE_PATH = "path=/";
const COOKIE_SAMESITE = "samesite=lax";

function writeCookie(name: string, value: string): void {
  if (typeof document === "undefined") return;
  document.cookie = `${name}=${encodeURIComponent(value)};${COOKIE_PATH};max-age=${COOKIE_MAX_AGE};${COOKIE_SAMESITE}`;
}

function expireCookie(name: string): void {
  if (typeof document === "undefined") return;
  document.cookie = `${name}=;${COOKIE_PATH};max-age=0;${COOKIE_SAMESITE}`;
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

/** Записать три cookie города (ТЗ §3.3). */
export function persistCityCookies(city: CityRef | null): void {
  if (city) {
    writeCookie("selected_city_id", city.id);
    writeCookie("selected_city_name", city.name);
    writeCookie("selected_city_slug", city.slug);
  } else {
    expireCookie("selected_city_id");
    expireCookie("selected_city_name");
    expireCookie("selected_city_slug");
  }
}

/** Синхронное чтение города из cookie — для инициализации стора на клиенте. */
export function readCityFromCookies(): CityRef | null {
  const name = readCookie("selected_city_name");
  const id = readCookie("selected_city_id");
  const slug = readCookie("selected_city_slug");
  if (!name) return null;
  return { id: id || `cookie:${slug || name}`, name, slug: slug || name };
}

// ---------------------------------------------------------------------------
// Стор
// ---------------------------------------------------------------------------
export type CityStatus = "idle" | "detecting" | "confirm" | "ready";

export interface RecentCity extends CityRef {
  selectedAt: number;
}

interface CityState {
  /** Подтверждённый (сохранённый) город. null — не выбран. */
  city: CityRef | null;
  /** idle | detecting | confirm (ждёт подтверждения баннером) | ready */
  status: CityStatus;
  /** Определённый автоматически город, ждущий подтверждения (ТЗ §2.1). */
  pendingCity: CityRef | null;
  /** Детекция уже выполнялась (не спрашиваем повторно в той же копии браузера). */
  detectionDone: boolean;
  /** Недавно выбранные города (макс. 5, ТЗ §2.3). */
  recentCities: RecentCity[];
  /** Открыт ли селектор (единая точка для десктоп-поповера и мобайл-shet). */
  selectorOpen: boolean;
  /** Показан ли баннер подтверждения. */
  bannerOpen: boolean;

  /** Сохранить город: стор + cookie + localStorage + синхронизация useAppStore. */
  applyCity: (city: CityRef, opts?: { syncAppStore?: boolean }) => void;
  /** Показать баннер «Ваш город — X?» с pending-городом. */
  setPendingCity: (city: CityRef) => void;
  confirmPendingCity: () => void;
  declinePendingCity: () => void;
  setSelectorOpen: (open: boolean) => void;
  setBannerOpen: (open: boolean) => void;
  markDetectionDone: () => void;
  /** Сброс города (для настроек/тестов): cookie гасятся, useAppCity → null. */
  clearCity: () => void;
}

const RECENT_LIMIT = 5;

/** Начальный город: синхронно из cookie (только клиент). */
function initialCity(): CityRef | null {
  if (typeof window === "undefined") return null;
  return readCityFromCookies();
}

/**
 * Мерж persist-состояния: cookie-инициализированный `city` каноничен (свежее),
 * из localStorage берём только recentCities/detectionDone.
 */
function mergeState(persisted: unknown, current: CityState): CityState {
  const p = (persisted || {}) as Partial<CityState>;
  return {
    ...current,
    recentCities: Array.isArray(p.recentCities) ? p.recentCities : current.recentCities,
    detectionDone: p.detectionDone === true,
    city: current.city ?? (p.city as CityRef | null | undefined) ?? null,
  };
}

export const useCityStore = create<CityState>()(
  persist(
    (set, get) => ({
      city: initialCity(),
      status: "idle",
      pendingCity: null,
      detectionDone: false,
      recentCities: [],
      selectorOpen: false,
      bannerOpen: false,

      applyCity: (city, opts) => {
        const now = Date.now();
        const recent: RecentCity[] = [
          { ...city, selectedAt: now },
          ...get().recentCities.filter((c) => c.id !== city.id),
        ].slice(0, RECENT_LIMIT);

        set({
          city,
          status: "ready",
          pendingCity: null,
          bannerOpen: false,
          selectorOpen: false,
          recentCities: recent,
        });
        persistCityCookies(city);

        // ТЗ §3.4: город влияет на выдачу кондитеров/товаров/рекомендаций —
        // синхронизируем большой стор (на него завязаны существующие страницы).
        if (opts?.syncAppStore !== false && typeof window !== "undefined") {
          useAppStore.getState().setUserCity(city.name);
        }
      },

      setPendingCity: (city) => {
        set({ pendingCity: city, status: "confirm", bannerOpen: true });
      },

      confirmPendingCity: () => {
        const pending = get().pendingCity;
        if (pending) get().applyCity(pending);
        set({ pendingCity: null, status: get().city ? "ready" : "idle", bannerOpen: false });
      },

      declinePendingCity: () => {
        set({
          pendingCity: null,
          bannerOpen: false,
          status: get().city ? "ready" : "idle",
          selectorOpen: true, // ТЗ §2.1: при отказе открываем полноценный селектор
        });
      },

      setSelectorOpen: (open) => set({ selectorOpen: open }),
      setBannerOpen: (open) => set({ bannerOpen: open }),
      markDetectionDone: () => set({ detectionDone: true }),

      clearCity: () => {
        set({ city: null, status: "idle", pendingCity: null, bannerOpen: false });
        persistCityCookies(null);
        if (typeof window !== "undefined") {
          useAppStore.getState().setUserCity(null);
        }
      },
    }),
    {
      name: "conditera-city",
      storage: createJSONStorage(() => {
        if (typeof window === "undefined") {
          return { getItem: () => null, setItem: () => {}, removeItem: () => {} };
        }
        return localStorage;
      }),
      partialize: (state) => ({
        recentCities: state.recentCities,
        detectionDone: state.detectionDone,
      }) as unknown as CityState,
      merge: mergeState,
    }
  )
);
