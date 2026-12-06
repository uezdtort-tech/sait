"use client";

/**
 * ThemeToggle — переключатель темы (переработан, указание владельца 2026-12).
 *
 * Два раздела:
 *  1. Режим: Светлая / Тёмная / Системная — next-themes (класс .dark, без FOUC).
 *  2. Схема: Вишня / Рубин / Мёд / Мята / Лаванда / Какао — data-theme на <html>,
 *     каждая со своей палитрой, шрифтом заголовков, радиусами и тенями.
 *
 * Ранее: бинарный zustand-toggle light↔dark (мигание при загрузке, без system).
 * Миграция старого выбора — инлайн-скрипт в layout.tsx.
 */

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Monitor, Moon, Palette, Sun } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import {
  THEME_SCHEMES,
  currentSchemeFromDom,
  setThemeScheme,
  subscribeThemeScheme,
  type ThemeSchemeId,
} from "@/components/layout/theme-scheme";

const MODE_OPTIONS = [
  { id: "light", label: "Светлая", icon: Sun },
  { id: "dark", label: "Тёмная", icon: Moon },
  { id: "system", label: "Системная", icon: Monitor },
] as const;

type ModeId = (typeof MODE_OPTIONS)[number]["id"];

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [scheme, setSchemeState] = useState<ThemeSchemeId>("default");

  // После монтирования синхронизируемся с DOM (инлайн-скрипт применил
  // сохранённый выбор до гидрации) и подписываемся на смены.
  useEffect(() => {
    setMounted(true);
    setSchemeState(currentSchemeFromDom());
    const unsubscribe = subscribeThemeScheme(() => setSchemeState(currentSchemeFromDom()));
    return unsubscribe;
  }, []);

  const activeMode: ModeId = mounted && theme ? (theme as ModeId) : "system";
  const isDark = mounted && theme === "dark";

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          className="h-9 w-9 rounded-lg hover:bg-accent flex items-center justify-center transition-all"
          aria-label="Настройки темы и цветовой схемы"
          title="Тема и цветовая схема"
        >
          {/* До монтирования — нейтральная иконка (SSR-совместимо) */}
          {mounted && isDark ? (
            <Sun className="h-4 w-4 text-amber-500" aria-hidden="true" />
          ) : mounted ? (
            <Moon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          ) : (
            <Palette className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-3">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide px-1">
          Режим
        </p>
        <div className="mt-1.5 grid grid-cols-3 gap-1" role="group" aria-label="Режим темы">
          {MODE_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = activeMode === opt.id;
            return (
              <button
                key={opt.id}
                onClick={() => setTheme(opt.id)}
                className={`flex flex-col items-center gap-1 rounded-md px-2 py-2 text-xs font-medium transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
                aria-pressed={active}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {opt.label}
              </button>
            );
          })}
        </div>

        <Separator className="my-3" />

        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide px-1">
          Цветовая схема
        </p>
        <div className="mt-1.5 space-y-0.5 max-h-64 overflow-y-auto" role="group" aria-label="Цветовая схема">
          {THEME_SCHEMES.map((s) => {
            const active = scheme === s.id;
            return (
              <button
                key={s.id}
                onClick={() => setThemeScheme(s.id)}
                className={`flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors ${
                  active ? "bg-accent" : "hover:bg-accent/60"
                }`}
                aria-pressed={active}
              >
                <span
                  className="h-4 w-4 shrink-0 rounded-full border border-border"
                  style={{ background: s.swatch }}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm font-medium ${active ? "text-primary" : ""}`}>
                    {s.label}
                  </span>
                  <span className="block text-[11px] leading-snug text-muted-foreground truncate">
                    {s.description}
                  </span>
                </span>
                {active && (
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
