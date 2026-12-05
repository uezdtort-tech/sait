/**
 * Z-analytics (2026-12) — единая шина событий для трёх счётчиков площадки:
 *
 *   1. Яндекс Метрика  (id 111432662) — window.ym (см. lib/yandex-metrika.ts)
 *   2. Google Analytics (GTM-NBFSHZG5) — window.dataLayer
 *   3. VK Pixel         (882408489)   — VK.Retargeting (динамические события)
 *
 * Зачем: раньше каждый компонент дёргал window.ym напрямую (lib/yandex-metrika.ts),
 * а GTM/VK не получали ничего. Единая функция trackAnalytics() — точка входа для
 * НОВОГО кода: одно событие уезжает во все подключённые системы сразу, каждая
 * деградирует безопасно (счётчик не загружен / заблокирован — не падаем).
 *
 * Использование в клиентских компонентах:
 *   import { trackAnalytics } from "@/lib/analytics";
 *   trackAnalytics("add_to_cart", { product_id: "p1", price: 1500 });
 *
 * Имена событий рекомендуем держать в snake_case, параметр value — в рублях
 * (Метрика использует goal params, GA4 — event params, VK — просто дублирует).
 */

/* Глобальные Window.ym / Window.dataLayer уже декларированы в lib/yandex-metrika.ts —
   повторная declare global с другой сигнатурой ломает компиляцию (TS2717).
   Для VK используется локальный каст — см. trackAnalytics(). */

const METRIKA_ID = Number(process.env.NEXT_PUBLIC_YANDEX_METRIKA_ID || 111432662);
const VK_PIXEL_ID = process.env.NEXT_PUBLIC_VK_PIXEL_ID || "882408489";

export interface AnalyticsPayload {
  /** Человекочитаемая метка события (например, «Торт на заказ») */
  label?: string;
  /** Числовое значение в рублях (цена/сумма) */
  value?: number;
  /** Любые дополнительные параметры (id товара, категория и т.п.) */
  [key: string]: unknown;
}

/**
 * Отправить событие во все подключённые системы аналитики.
 * Безопасно вызывать где угодно на клиенте (SSR — no-op).
 */
export function trackAnalytics(event: string, payload: AnalyticsPayload = {}): void {
  if (typeof window === "undefined") return;

  // 1) Яндекс Метрика — параметры плоским объектом
  if (METRIKA_ID && typeof window.ym === "function") {
    try {
      window.ym(METRIKA_ID, "reachGoal", { ...payload, event });
    } catch {
      /* счётчик заблокирован (adblock) — молча пропускаем */
    }
  }

  // 2) GTM / GA4 — стандартный dataLayer push
  if (Array.isArray(window.dataLayer)) {
    try {
      window.dataLayer.push({ event, ...payload });
    } catch {
      /* dataLayer недоступен — пропускаем */
    }
  }

  // 3) VK Pixel — ретаргетинговое событие (если API загружен)
  const vk = (window as unknown as {
    VK?: { Retargeting?: { Event?: (event: string) => void } };
  }).VK;
  if (typeof vk?.Retargeting?.Event === "function") {
    try {
      vk.Retargeting!.Event!(event);
    } catch {
      /* VK API не готов — пропускаем */
    }
  }
}

/** Идентификаторы подключённых счётчиков (для диагностики и отладки) */
export const ANALYTICS_IDS = {
  metrika: METRIKA_ID,
  gtm: process.env.NEXT_PUBLIC_GTM_ID || "GTM-NBFSHZG5",
  vkPixel: VK_PIXEL_ID,
} as const;
