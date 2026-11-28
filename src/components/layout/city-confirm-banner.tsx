/**
 * city-confirm-banner.tsx — компактный баннер подтверждения города
 * (ТЗ «Город-селектор», §2.1): «Ваш город — Казань?»
 *   [Да, всё верно]  [Выбрать другой]
 *
 * Поведение:
 *   • Монтируется в шапке; при первом визите (нет сохранённого города и
 *     детекция ещё не выполнялась) запускает автоопределение;
 *   • Показывается, когда определение завершилось (status === 'confirm');
 *   • Автоскрытие через 20 с; «Выбрать другой» открывает полный селектор.
 *
 * Анимация — мягкая (fade + slide, framer-motion; ТЗ §6). position: fixed
 * под липкой шапкой (top-16), z-30 — не перекрывает контент, не мешает
 * кликам (обёртка pointer-events-none, карточка pointer-events-auto).
 */
"use client";

import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { MapPin, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCityStore } from "@/lib/city-store";
import { useChangeCity, useDetectCity } from "@/hooks/use-city";

const AUTO_DISMISS_MS = 20_000;

export function CityConfirmBanner() {
  const bannerOpen = useCityStore((s) => s.bannerOpen);
  const setBannerOpen = useCityStore((s) => s.setBannerOpen);
  const status = useCityStore((s) => s.status);
  const city = useCityStore((s) => s.city);
  const pendingCity = useCityStore((s) => s.pendingCity);
  const detectionDone = useCityStore((s) => s.detectionDone);
  const { detect } = useDetectCity();
  const { confirmPending, declinePending } = useChangeCity();

  // ТЗ §2.1: первый визит — определить город автоматически (однократно)
  useEffect(() => {
    if (!city && !detectionDone && status === "idle") {
      void detect();
    }
  }, [city, detectionDone, status, detect]);

  // Автоскрытие мягкого подтверждения
  useEffect(() => {
    if (!bannerOpen) return;
    const t = setTimeout(() => setBannerOpen(false), AUTO_DISMISS_MS);
    return () => clearTimeout(t);
  }, [bannerOpen, setBannerOpen]);

  const visible = bannerOpen && status === "confirm" && !!pendingCity;

  return (
    <AnimatePresence>
      {/* Ниже ВСЕЙ шапки: на lg+ у header вторая nav-строка (h-11) —
          суммарно 64+44=108px; ниже lg — только верхняя строка (64px) */}
      {visible && pendingCity && (
        <div className="fixed top-16 lg:top-[108px] inset-x-0 z-30 flex justify-center px-3 pointer-events-none">
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            className="pointer-events-auto w-full max-w-[540px] bg-card border border-border/60 rounded-xl shadow-lg p-3 pl-4 flex items-center gap-3"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10">
              <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium whitespace-nowrap">
                Ваш город — {pendingCity.name}?
              </div>
              {pendingCity.region && pendingCity.region !== pendingCity.name && (
                <div className="text-xs text-muted-foreground truncate">
                  {pendingCity.region}
                </div>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button size="sm" className="h-8 px-3 text-xs" onClick={confirmPending}>
                Да, всё верно
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 px-3 text-xs"
                onClick={declinePending}
              >
                Выбрать другой
              </Button>
            </div>
            <button
              onClick={() => setBannerOpen(false)}
              className="absolute top-1.5 right-1.5 h-6 w-6 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
              aria-label="Скрыть"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
