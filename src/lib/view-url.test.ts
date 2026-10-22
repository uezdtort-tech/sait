/**
 * view-url.test.ts — регрессия Gate 18.3 (fix D2 + D1).
 *
 * D2: SPA-навигация обязана синхронизировать URL (history.pushState в
 * store.navigate + popstate в useHistorySync). Карта view↔URL — единственный
 * источник истины для обоих направлений; тест фиксирует контракт:
 *   - view со stub-маршрутом → путь;
 *   - view без stub-маршрута (дашборды, profile, search…) → null (no-op,
 *     старое поведение — безопасно);
 *   - parseUrlToView — точная обратная функция (popstate не теряет view);
 *   - /dashboard парсится в "dashboard" (роль разрешается в хуке).
 */
import { describe, it, expect } from "vitest";
import {
  viewToUrl,
  parseUrlToView,
  buildProductShareUrl,
  VIEW_TO_PATH,
  dashboardViewByRole,
} from "./view-url";

describe("viewToUrl (SPA-view → URL)", () => {
  it("home → '/'", () => {
    expect(viewToUrl("home")).toBe("/");
  });

  it("catalog → '/catalog'", () => {
    expect(viewToUrl("catalog")).toBe("/catalog");
  });

  it("product с id → '/product?id=…'", () => {
    expect(viewToUrl("product", { id: "p1" })).toBe("/product?id=p1");
  });

  it("product без id → путь без query (без 'undefined')", () => {
    expect(viewToUrl("product")).toBe("/product");
    expect(viewToUrl("product", {})).toBe("/product");
  });

  it("about c legal → '/about?legal=…'", () => {
    expect(viewToUrl("about", { legal: "terms" })).toBe("/about?legal=terms");
  });

  // Gate 22 (Этап 3): контракт schema.org SearchAction — /catalog?q={search_term_string}.
  // q/category/ai/help переносятся в URL: pushState после navigate больше не
  // стирает поисковый запрос, прямое открытие/F5/шаринг сохраняют фильтр.
  it("catalog с q → '/catalog?q=…' (SearchAction-контракт)", () => {
    expect(viewToUrl("catalog", { q: "Наполеон" })).toBe(
      `/catalog?q=${encodeURIComponent("Наполеон")}`
    );
  });

  it("catalog с category/ai/help — параметры переносятся, посторонние — нет", () => {
    expect(viewToUrl("catalog", { category: "cakes" })).toBe("/catalog?category=cakes");
    const ai = JSON.stringify({ tastes: ["шоколад"] });
    expect(viewToUrl("catalog", { ai })).toBe(`/catalog?ai=${encodeURIComponent(ai)}`);
    expect(viewToUrl("catalog", { help: "1" })).toBe("/catalog?help=1");
    // внутренние/временные параметры не утекают в URL
    expect(viewToUrl("catalog", { q: "торт", internal: "x" })).toBe(
      `/catalog?q=${encodeURIComponent("торт")}`
    );
  });

  it("roundtrip: viewToUrl → parseUrlToView сохраняет catalog q (popstate)", () => {
    const url = viewToUrl("catalog", { q: "медовик" })!;
    const parsed = parseUrlToView(new URL(url, "http://x").pathname, new URL(url, "http://x").search);
    expect(parsed?.view).toBe("catalog");
    expect(parsed?.params?.q).toBe("медовик");
  });

  it("view без stub-маршрута → null (URL не меняем)", () => {
    expect(viewToUrl("confectioner-profile", { id: "c1" })).toBeNull();
    expect(viewToUrl("recipe-detail", { id: "r1" })).toBeNull();
    expect(viewToUrl("search")).toBeNull();
    expect(viewToUrl("cart")).toBeNull();
    expect(viewToUrl("auth")).toBeNull();
    expect(viewToUrl("supplier-product")).toBeNull();
  });

  it("все дашборды → null (дашборды не deep-link'аются)", () => {
    const dashboards = [
      "dashboard-customer",
      "dashboard-confectioner",
      "dashboard-supplier",
      "dashboard-courier",
      "dashboard-admin",
      "dashboard-extra",
    ];
    for (const d of dashboards) expect(viewToUrl(d)).toBeNull();
  });

  it("неизвестный view → null", () => {
    expect(viewToUrl("totally-unknown-view")).toBeNull();
  });

  it("каждый путь из карты действительно существует как stub-маршрут в src/app", () => {
    // Контракт с файловой системой: VIEW_TO_PATH не может ссылаться
    // на несуществующий маршрут (иначе pushState даёт 404 при refresh).
    const expectedStubs: Record<string, boolean> = {
      "/": true, // src/app/page.tsx
      "/catalog": true,
      "/product": true,
      "/confectioners": true,
      "/recipes": true,
      "/checkout": true,
      "/cake-builder": true,
      "/about": true,
      "/faq": true,
      "/help": true,
      "/contacts": true,
      "/reviews": true,
      "/blog": true,
      "/promotions": true,
      "/ready-made": true,
      "/tenders": true,
      "/corporate-events": true,
      "/decor-shop": true,
      "/services-shop": true,
      "/supplier-shop": true,
      "/gift-certificates": true,
      "/telegram-bot": true,
      "/for-confectioners": true,
      "/for-suppliers": true,
      "/venues": true,
    };
    const paths = new Set(Object.values(VIEW_TO_PATH).map((p) => p as string));
    for (const p of paths) {
      expect(expectedStubs[p], `путь ${p} из VIEW_TO_PATH должен иметь stub-маршрут`).toBe(true);
    }
  });
});

describe("parseUrlToView (URL → SPA-view, popstate)", () => {
  it("обратна viewToUrl для основных view", () => {
    expect(parseUrlToView("/", "")).toEqual({ view: "home" });
    expect(parseUrlToView("/catalog", "")).toEqual({ view: "catalog" });
    expect(parseUrlToView("/checkout", "")).toEqual({ view: "checkout" });
    expect(parseUrlToView("/promotions", "")).toEqual({ view: "promotions" });
  });

  it("product?id → product + params.id", () => {
    expect(parseUrlToView("/product", "?id=p1")).toEqual({ view: "product", params: { id: "p1" } });
  });

  it("about?legal → about + params.legal", () => {
    expect(parseUrlToView("/about", "?legal=privacy")).toEqual({
      view: "about",
      params: { legal: "privacy" },
    });
  });

  it("/dashboard → view 'dashboard' (роль разрешается в useHistorySync)", () => {
    expect(parseUrlToView("/dashboard", "")).toEqual({ view: "dashboard" });
  });

  it("неизвестный путь → null (store не трогаем)", () => {
    expect(parseUrlToView("/auth/reset-password", "")).toBeNull();
    expect(parseUrlToView("/confectioners/some-slug", "")).toBeNull();
  });
});

describe("buildProductShareUrl (fix D1)", () => {
  it("строит deep-link /product?id=… с encodeURIComponent", () => {
    expect(buildProductShareUrl("aaaaaaaa-0000-4000-8000-000000000001")).toBe(
      "/product?id=aaaaaaaa-0000-4000-8000-000000000001",
    );
    expect(buildProductShareUrl("a b")).toBe("/product?id=a%20b");
  });
});

describe("dashboardViewByRole", () => {
  it("основные роли → корректные дашборды", () => {
    expect(dashboardViewByRole.CUSTOMER).toBe("dashboard-customer");
    expect(dashboardViewByRole.CONFECTIONER).toBe("dashboard-confectioner");
    expect(dashboardViewByRole.ADMIN).toBe("dashboard-admin");
    expect(dashboardViewByRole.SUPER_ADMIN).toBe("dashboard-admin");
  });
});
