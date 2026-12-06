"use client";

/**
 * Система цветовых схем Conditera (указание владельца, 2026-12).
 *
 * Два независимых измерения темы:
 *   1. Режим light/dark/system — next-themes (класс .dark на <html>).
 *   2. Схема (палитра) — атрибут data-theme на <html>, 6 значений:
 *      default (вишня — фирменная), ruby, honey, mint, lavender, cocoa.
 *      CSS-блоки схем в globals.css (секция MULTI-THEME) переопределяют
 *      палитру, радиусы, тени и шрифт заголовков.
 *
 * Персист схемы — localStorage «conditera-theme-scheme»; до гидрации его
 * применяет инлайн-скрипт в layout.tsx (без FOUC). Этот модуль даёт
 * клиентский хук и setter с кросс-обновлением подписчиков.
 */

export const THEME_SCHEMES = [
  {
    id: "default",
    label: "Вишня",
    description: "Фирменная — молочный фон, вишнёвый акцент, антиква",
    swatch: "oklch(0.47 0.17 14)",
  },
  {
    id: "ruby",
    label: "Рубин",
    description: "Гранатовый акцент, курсивная антиква, чёткие грани",
    swatch: "oklch(0.45 0.19 22)",
  },
  {
    id: "honey",
    label: "Мёд",
    description: "Янтарный акцент, рукописные заголовки, крупные радиусы",
    swatch: "oklch(0.62 0.14 70)",
  },
  {
    id: "mint",
    label: "Мята",
    description: "Мятный акцент, гротеск-заголовки, плоские тени",
    swatch: "oklch(0.50 0.12 155)",
  },
  {
    id: "lavender",
    label: "Лаванда",
    description: "Сливовый акцент, розовый крем, округлые формы",
    swatch: "oklch(0.50 0.13 320)",
  },
  {
    id: "cocoa",
    label: "Какао",
    description: "Шоколадный акцент, латте-фон, плотные тёплые тени",
    swatch: "oklch(0.42 0.08 45)",
  },
] as const;

export type ThemeSchemeId = (typeof THEME_SCHEMES)[number]["id"];

export const THEME_SCHEME_STORAGE_KEY = "conditera-theme-scheme";
const VALID_IDS = new Set<string>(THEME_SCHEMES.map((s) => s.id));

type Listener = () => void;
const listeners = new Set<Listener>();

/** Текущая схема из DOM-атрибута (SSR — всегда default). */
export function currentSchemeFromDom(): ThemeSchemeId {
  if (typeof document === "undefined") return "default";
  const attr = document.documentElement.getAttribute("data-theme");
  return attr && VALID_IDS.has(attr) ? (attr as ThemeSchemeId) : "default";
}

function emit() {
  listeners.forEach((l) => l());
}

/** Применить схему: DOM-атрибут + localStorage + уведомление подписчиков. */
export function setThemeScheme(id: ThemeSchemeId): void {
  if (typeof document === "undefined") return;
  const html = document.documentElement;
  if (id === "default") {
    html.removeAttribute("data-theme");
  } else {
    html.setAttribute("data-theme", id);
  }
  try {
    localStorage.setItem(THEME_SCHEME_STORAGE_KEY, id);
  } catch {
    // приватный режим — схема не персистится, работает до перезагрузки
  }
  emit();
}

export function subscribeThemeScheme(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export { VALID_IDS };
