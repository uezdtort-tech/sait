/**
 * city-store.ts — Zustand-стор города пользователя (ТЗ «Город-селектор», §4.3).
 *
 * Контракт хранения (ТЗ §3.3):
 *   - localStorage: zustand persist «conditera-city» (недавние города + флаг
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
import type { City, CitySource } from "@/types/city";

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
export function persistCityCookies(city: City | null): void {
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
export function readCityFromCookies(): City | null {
  const name = readCookie("selected_city_name");
  const id = readCookie("selected_city_id");
  const slug = readCookie("selected_city_slug");
  if (!name) return null;
  return {
    id: id || `cookie:${slug || name}`,
    name,
    slug: slug || name,
    region: null,
    latitude: null,
    longitude: null,
    isMajor: false,
  };
}

// ---------------------------------------------------------------------------
// Стор
// ---------------------------------------------------------------------------
export type CityStatus = "idle" | "detecting" | "confirm" | "ready";

export interface RecentCity extends City {
  selectedAt: number;
}

interface CityStoreState {
  /** Подтверждённый (сохранённый) город. null — не выбран. */
  city: City | null;
  /** idle | detecting | confirm (ждёт подтверждения баннером) | ready */
  status: CityStatus;
  /** Определённый автоматически город, ждущий подтверждения (ТЗ §2.1). */
  pendingCity: City | null;
  /** Детекция уже выполнялась (не спрашиваем повторно в той же копии браузера). */
  detectionDone: boolean;
  /** Источник текущего города (контракт CityClientState.source). */
  source: CitySource;
  /** Недавно выбранные города (макс. 5, ТЗ §2.3). */
  recentCities: RecentCity[];
  /** Открыт ли селектор (единая точка для десктоп-поповера и мобайл-sheet). */
  selectorOpen: boolean;
  /** Показан ли баннер подтверждения. */
  bannerOpen: boolean;

  /** Сохранить город: стор + cookie + localStorage + синхронизация useAppStore. */
  applyCity: (city: City, opts?: { source?: CitySource; syncAppStore?: boolean }) => void;
  /** Показать баннер «Ваш город — X?» с pending-городом. */
  setPendingCity: (city: City, source?: CitySource) => void;
  confirmPendingCity: () => void;
  declinePendingCity: () => void;
  setSelectorOpen: (open: boolean) => void;
  setBannerOpen: (open: boolean) => void;
  markDetectionDone: () => void;
  /** Сброс города (настройки/тесты): cookie гасятся, useAppStore → null. */
  clearCity: () => void;
  /** Пост-монтажная гидрация города из cookie/localStorage (однократно). */
  initFromCookies: () => void;
  /** Внутреннее: город, восстановленный из persist (неcookie-канал). */
  _persistedCity?: City | null;
}

const RECENT_LIMIT = 5;

/**
 * Начальный город: всегда null — SSR и первый клиентский рендер совпадают
 * (без ошибок гидрации). Сохранённый город подставляется ПОСЛЕ монтирования
 * через initFromCookies() (вызывается из CitySelector) — смещение ширины
 * триггера после гидрации минимально и не создаёт значимого CLS.
 */
function initialCity(): City | null {
  return null;
}

/**
 * Мерж persist-состояния: cookie-инициализированный `city` каноничен (свежее),
 * из localStorage берём только recentCities/detectionDone.
 */
function mergeState(persisted: unknown, current: CityStoreState): CityStoreState {
  const p = (persisted || {}) as Partial<CityStoreState>;
  return {
    ...current,
    recentCities: Array.isArray(p.recentCities) ? p.recentCities : current.recentCities,
    detectionDone: p.detectionDone === true,
    city: (p.city as City | null | undefined) ?? current.city ?? null,
  };
}

export const useCityStore = create<CityStoreState>()(
  persist(
    (set, get) => ({
      city: initialCity(),
      status: "idle",
      pendingCity: null,
      detectionDone: false,
      source: null,
      recentCities: [],
      selectorOpen: false,
      bannerOpen: false,

      /**
       * Гидрация города из cookie после монтирования (ТЗ §4.4):
       * вызывается один раз из CitySelector. Cookie каноничны (сервер тоже
       * их видит); localStorage-город используется как fallback, если cookie
       * стёрты (нет сети — ТЗ §5 «последний сохранённый город»).
       */
      initFromCookies: () => {
        if (get().city) return;
        const fromCookie = readCityFromCookies();
        const fromPersist = get()._persistedCity;
        const city = fromCookie ?? fromPersist ?? null;
        if (!city) return;
        set({ city, source: "storage" });
        if (typeof window !== "undefined") {
          const app = useAppStore.getState();
          if (app.userCity !== city.name) app.setUserCity(city.name);
        }
      },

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
          source: opts?.source ?? get().source ?? "manual",
        });
        persistCityCookies(city);

        // ТЗ §3.4: город влияет на выдачу кондитеров/товаров/рекомендаций —
        // синхронизируем большой стор (на него завязаны существующие страницы).
        if (opts?.syncAppStore !== false && typeof window !== "undefined") {
          useAppStore.getState().setUserCity(city.name);
        }
      },

      setPendingCity: (city, source) => {
        set({ pendingCity: city, status: "confirm", bannerOpen: true, source: source ?? "geo" });
      },

      confirmPendingCity: () => {
        const pending = get().pendingCity;
        const source = get().source === "ip" ? "ip" : get().source === "manual" ? "manual" : "geo";
        if (pending) get().applyCity(pending, { source });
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
        set({ city: null, status: "idle", pendingCity: null, bannerOpen: false, source: null });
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
        city: state.city, // fallback-город для «нет сети» (cookie — основной канал)
      }) as unknown as CityStoreState,
      merge: (persisted, current) => {
        const merged = mergeState(persisted, current);
        // persist-город НЕ применяем сразу (гидрация React): откладываем в
        // _persistedCity — заберёт initFromCookies() после монтирования.
        if (merged.city) {
          return { ...merged, _persistedCity: merged.city, city: current.city };
        }
        return merged;
      },
    }
  )
);
