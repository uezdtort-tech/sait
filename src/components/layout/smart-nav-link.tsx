"use client";

/**
 * SmartNavLink — ссылка-навигация SPA с настоящим href.
 *
 * SEO-аудит conditera.ru (2026-12-16, #5): навигация шапки/футера/главной
 * состояла из <button onClick={navigate(...)}> — в HTML не было НИ ОДНОЙ
 * <a href> на разделы сайта, краулер не мог пройти перелинковку.
 *
 * Решение (progressive enhancement): рендерим <a href="/catalog"> — робот
 * и «открыть в новой вкладке» идут по URL; обычный клик перехватывается
 * (preventDefault) и выполняет SPA-переход navigate(view) без перезагрузки
 * оболочки. Модификаторы (Ctrl/Cmd/Shift/Alt, средняя кнопка) не
 * перехватываются — нативное поведение браузера.
 */

import type { MouseEvent, ReactNode } from "react";
import { useAppStore } from "@/lib/store";

/** SPA-view → реальный URL маршрута (для <a href>) */
export const VIEW_HREF: Record<string, string> = {
  home: "/",
  catalog: "/catalog",
  product: "/catalog",
  confectioners: "/confectioners",
  "confectioner-profile": "/confectioners",
  promotions: "/promotions",
  recipes: "/recipes",
  "recipe-detail": "/recipes",
  "ready-made": "/ready-made",
  "corporate-events": "/corporate-events",
  "decor-shop": "/decor-shop",
  "services-shop": "/services-shop",
  venues: "/venues",
  "supplier-shop": "/supplier-shop",
  "gift-certificates": "/gift-certificates",
  "for-confectioners": "/for-confectioners",
  "for-suppliers": "/for-suppliers",
  tenders: "/tenders",
  blog: "/blog",
  about: "/about",
  // Правовые документы живут на /about?legal=<doc> (about-маршрут читает
  // searchParams и передаёт их в RouteFallback) — отдельного /legal нет.
  legal: "/about",
  contacts: "/contacts",
  help: "/help",
  faq: "/faq",
  reviews: "/reviews",
  "telegram-bot": "/telegram-bot",
  "cake-builder": "/cake-builder",
  checkout: "/checkout",
  login: "/login",
  // Кабинеты всех ролей — единый маршрута /dashboard (noindex)
  "dashboard-customer": "/dashboard",
  "dashboard-confectioner": "/dashboard",
  "dashboard-supplier": "/dashboard",
  "dashboard-courier": "/dashboard",
  "dashboard-admin": "/dashboard",
  "dashboard-extra": "/dashboard",
};

/** URL для view с учётом params: params → query-string
 *  (legal: {legal:"privacy"} → /about?legal=privacy;
 *   catalog: {category:"cakes"} → /catalog?category=cakes). */
export function hrefForView(view: string, params?: Record<string, string>): string {
  const base = VIEW_HREF[view];
  if (!base) return "/";
  if (params && Object.keys(params).length > 0) {
    const qs = new URLSearchParams(params).toString();
    if (qs) return `${base}?${qs}`;
  }
  return base;
}

interface SmartNavLinkProps {
  /** SPA-view (ключ навигации store) */
  view: string;
  /** Параметры view (например { legal: "privacy" }) */
  params?: Record<string, string>;
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
  /** Колбэк после SPA-перехода (закрыть мобильное меню и т.п.) */
  onNavigate?: () => void;
}

export function SmartNavLink({
  view,
  params,
  children,
  className,
  ariaLabel,
  onNavigate,
}: SmartNavLinkProps) {
  const navigate = useAppStore((s) => s.navigate);

  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented) return;
    // Модификаторы / средняя кнопка — нативное поведение (новая вкладка, меню)
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(view as never, params);
    onNavigate?.();
  };

  return (
    <a
      href={hrefForView(view, params)}
      onClick={handleClick}
      className={className}
      aria-label={ariaLabel}
    >
      {children}
    </a>
  );
}
