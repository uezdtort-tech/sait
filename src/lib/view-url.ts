/**
 * view-url.ts — единая карта SPA-view ↔ URL (Gate 18.3, fix D2).
 *
 * Проблема: store.navigate() переключал view без записи history —
 * кнопка «Назад» покидала сайт, F5 терял карточку товара, а
 * deep-link /product?id=… был недостижим из интерфейса.
 *
 * Решение: navigate() делает history.pushState по карте ниже;
 * useHistorySync() обрабатывает popstate (кнопки Back/Forward).
 *
 * Принцип минимальности (Gate 18.8): в карту включены ТОЛЬКО view,
 * у которых есть реальный stub-маршрут в src/app (page.tsx).
 * View без маршрута (confectioner-profile, recipe-detail, дашборды,
 * search/cart/auth) возвращают null → URL не меняется (старое
 * поведение), риск регрессии минимален.
 */
import type { ViewKey, Role } from "@/lib/types";

/**
 * View → путь (без query). Только stub-маршруты, существующие в src/app.
 * product — особый случай: путь + ?id= (см. viewToUrl).
 */
export const VIEW_TO_PATH: Partial<Record<ViewKey, string>> = {
  home: "/",
  catalog: "/catalog",
  product: "/product",
  confectioners: "/confectioners",
  recipes: "/recipes",
  checkout: "/checkout",
  "cake-builder": "/cake-builder",
  about: "/about",
  legal: "/about", // legal-view рендерится через /about?legal=…
  faq: "/faq",
  help: "/help",
  contacts: "/contacts",
  reviews: "/reviews",
  blog: "/blog",
  promotions: "/promotions",
  "ready-made": "/ready-made",
  tenders: "/tenders",
  "corporate-events": "/corporate-events",
  "decor-shop": "/decor-shop",
  "services-shop": "/services-shop",
  "supplier-shop": "/supplier-shop",
  "gift-certificates": "/gift-certificates",
  "telegram-bot": "/telegram-bot",
  "for-confectioners": "/for-confectioners",
  "for-suppliers": "/for-suppliers",
  venues: "/venues",
};

/** Query-параметры, которые переносятся в URL для соответствующих view.
 *  Gate 22 (Этап 3): catalog — q/category/ai/help — параметры, которые читает
 *  CatalogPage (nav.params): без них pushState после navigate СТИРАЛ ?q из
 *  адресной строки (контракт schema.org SearchAction /catalog?q={search_term_string}
 *  нарушался: прямое открытие ссылки / F5 / «поделиться» теряли поисковый запрос). */
const PARAM_KEYS_BY_VIEW: Partial<Record<string, readonly string[]>> = {
  product: ["id"],
  "recipe-detail": ["id"],
  about: ["legal"],
  legal: ["legal"],
  catalog: ["q", "category", "ai", "help"],
};

/**
 * view + params → относительный URL для history.pushState.
 * null → view не имеет stub-маршрута, URL менять нельзя (безопасный no-op).
 */
export function viewToUrl(view: string, params?: Record<string, string>): string | null {
  const path = VIEW_TO_PATH[view as ViewKey];
  if (!path) return null;

  const paramKeys = PARAM_KEYS_BY_VIEW[view];
  if (!paramKeys || !params) return path === "/" ? "/" : path;

  const search = new URLSearchParams();
  for (const key of paramKeys) {
    const value = params[key];
    if (value) search.set(key, value);
  }
  const qs = search.toString();
  if (path === "/") return qs ? `/?${qs}` : "/";
  return qs ? `${path}?${qs}` : path;
}

/** Обратная карта: путь → view (для popstate). Производится от VIEW_TO_PATH.
 * First-wins по пути: /about → view "about" (legal-параметр обрабатывается
 * внутри about), а не "legal" — иначе popstate с /about?legal=X менял бы
 * view на "legal". */
const PATH_TO_VIEW: Record<string, string> = {};
for (const [view, path] of Object.entries(VIEW_TO_PATH)) {
  const p = path as string;
  if (!(p in PATH_TO_VIEW)) PATH_TO_VIEW[p] = view;
}

/**
 * URL → view + params (parseUrlToView). Используется в popstate-обработчике.
 * Особые случаи: "/dashboard" → view "dashboard" (конкретный дашборд
 * разрешается по роли в useHistorySync); нераспознанный путь → null.
 */
export function parseUrlToView(
  pathname: string,
  search: string,
): { view: string; params?: Record<string, string> } | null {
  if (pathname === "/dashboard") return { view: "dashboard" };

  const view = PATH_TO_VIEW[pathname];
  if (!view) return null;

  const paramKeys = PARAM_KEYS_BY_VIEW[view];
  if (!paramKeys) return { view };

  const searchParams = new URLSearchParams(search);
  const params: Record<string, string> = {};
  for (const key of paramKeys) {
    const value = searchParams.get(key);
    if (value) params[key] = value;
  }
  return { view, params: Object.keys(params).length > 0 ? params : undefined };
}

/**
 * Ссылка «Поделиться» для карточки товара (fix D1).
 * Относительный путь — origin добавляет вызывающий код (build-time
 * NEXT_PUBLIC_APP_URL может отличаться от текущего хоста превью).
 */
export function buildProductShareUrl(productId: string): string {
  return `/product?id=${encodeURIComponent(productId)}`;
}

/**
 * Role → dashboard-view (перенесено из route-fallback.tsx, единственный
 * источник истины; route-fallback реэкспортирует для совместимости).
 */
export const dashboardViewByRole: Partial<Record<Role, string>> = {
  GUEST: "home",
  CUSTOMER: "dashboard-customer",
  CONFECTIONER: "dashboard-confectioner",
  STUDIO: "dashboard-confectioner",
  SUPPLIER: "dashboard-supplier",
  COURIER: "dashboard-courier",
  ADMIN: "dashboard-admin",
  SUPER_ADMIN: "dashboard-admin",
  MODERATOR: "dashboard-extra",
  SUPPORT: "dashboard-extra",
  BLOGGER: "dashboard-extra",
  TASTER: "dashboard-extra",
  FRANCHISEE: "dashboard-extra",
  NUTRITIONIST: "dashboard-extra",
  CORPORATE_CLIENT: "dashboard-extra",
  COPYWRITER: "dashboard-extra",
  FOOD_SERVICE: "dashboard-extra",
  EVENT_ORGANIZER: "dashboard-extra",
  PICKUP_POINT: "dashboard-extra",
  WHOLESALER: "dashboard-extra",
  QUALITY_INSPECTOR: "dashboard-extra",
  CERTIFICATION_AGENT: "dashboard-extra",
  VENUE_OWNER: "dashboard-extra",
  ANIMATOR_AGENCY: "dashboard-extra",
  RECREATION_CENTER: "dashboard-extra",
  KIDS_CLUB: "dashboard-extra",
  FLORIST: "dashboard-extra",
  INSPECTOR: "dashboard-extra",
};
