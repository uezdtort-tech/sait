/**
 * useSeoMetadata — клиентский хук для обновления <title>, meta description
 * и canonical URL в зависимости от текущего view SPA.
 *
 * Почему клиентский: приложение — SPA через Zustand store (один route /).
 * Серверный metadata виден только при первом заходе на URL, поэтому при
 * client-side переходах (SPA-навигация без смены маршрута) обновляем
 * мета-теги на лету в useEffect.
 *
 * SEO-аудит 2026-12-16: тексты ЕДИНЫ с серверными метаданными — оба источника
 * берут title/description из src/lib/seo-pages.ts (SEO_PAGES). Раньше карта
 * VIEW_META дублировала тексты вручную и расходилась с сервером.
 *
 * Что делает хук:
 *  1. Устанавливает <title> (уникальный для каждой страницы)
 *  2. Устанавливает <meta name="description">
 *  3. Обновляет <link rel="canonical">
 *  4. Обновляет og:title, og:description, og:url
 *  5. На dashboard/* / checkout / cart — добавляет noindex (приватные страницы)
 */
"use client";

import { useEffect } from "react";
import { APP_URL } from "@/lib/app-url";
import { SEO_PAGES, type SeoPage } from "./seo-pages";

/** Карта SPA-view → ключ страницы в SEO_PAGES (путь без ведущего слеша; "" — главная). */
const VIEW_TO_PAGE: Record<string, string> = {
  home: "",
  catalog: "catalog",
  product: "product",
  confectioners: "confectioners",
  "confectioner-profile": "confectioners",
  promotions: "promotions",
  recipes: "recipes",
  "recipe-detail": "recipes",
  "ready-made": "ready-made",
  "corporate-events": "corporate-events",
  "decor-shop": "decor-shop",
  "services-shop": "services-shop",
  venues: "venues",
  "supplier-shop": "supplier-shop",
  "gift-certificates": "gift-certificates",
  "for-confectioners": "for-confectioners",
  "for-suppliers": "for-suppliers",
  tenders: "tenders",
  blog: "blog",
  about: "about",
  legal: "legal",
  contacts: "contacts",
  help: "help",
  faq: "faq",
  reviews: "reviews",
  "telegram-bot": "telegram-bot",
  checkout: "checkout",
  cart: "cart",
};

/**
 * Резолв SEO-меты по view: сначала прямая карта, затем все dashboard-*
 * (noindex-кабинеты), затем главная.
 */
function resolvePage(view: string): SeoPage {
  const key = VIEW_TO_PAGE[view];
  if (key !== undefined && SEO_PAGES[key]) return SEO_PAGES[key];
  if (view && view.startsWith("dashboard-")) return SEO_PAGES.dashboard;
  return SEO_PAGES[""];
}

function setOrUpdateTag(selector: string, attr: string, attrValue: string, content: string) {
  let tag = document.head.querySelector(selector);
  if (!tag) {
    tag = document.createElement(selector.split("[")[0]);
    document.head.appendChild(tag);
  }
  tag.setAttribute(attr, attrValue);
  tag.setAttribute("content", content);
}

function setOrUpdateLink(rel: string, href: string) {
  let link = document.head.querySelector(`link[rel="${rel}"]`);
  if (!link) {
    link = document.createElement("link");
    link.setAttribute("rel", rel);
    document.head.appendChild(link);
  }
  link.setAttribute("href", href);
}

function setOrUpdateMetaRobots(content: string) {
  let meta = document.head.querySelector('meta[name="robots"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.setAttribute("name", "robots");
    document.head.appendChild(meta);
  }
  meta.setAttribute("content", content);
}

/**
 * Хук: обновляет SEO-теги при смене view.
 * Используется в корневом page.tsx, route-fallback, recipes-route и dashboard.
 */
export function useSeoMetadata(view: string) {
  useEffect(() => {
    const meta = resolvePage(view);

    // 1. <title>
    document.title = meta.title;

    // 2. <meta name="description">
    setOrUpdateTag('meta[name="description"]', "name", "description", meta.description);

    // 3. <link rel="canonical">
    if (meta.path) {
      setOrUpdateLink("canonical", `${APP_URL}${meta.path}`);
    }

    // 4. OpenGraph update
    setOrUpdateTag('meta[property="og:title"]', "property", "og:title", meta.title);
    setOrUpdateTag('meta[property="og:description"]', "property", "og:description", meta.description);
    setOrUpdateTag('meta[property="og:url"]', "property", "og:url", `${APP_URL}${meta.path || "/"}`);

    // 5. Twitter Card update
    setOrUpdateTag('meta[name="twitter:title"]', "name", "twitter:title", meta.title);
    setOrUpdateTag('meta[name="twitter:description"]', "name", "twitter:description", meta.description);

    // 6. robots meta — noindex для приватных страниц
    if (meta.noindex) {
      setOrUpdateMetaRobots("noindex, nofollow");
    } else {
      setOrUpdateMetaRobots("index, follow");
    }
  }, [view]);
}
