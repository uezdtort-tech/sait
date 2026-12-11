/**
 * city-selector.tsx — триггер города в шапке + контейнеры (ТЗ §4.3).
 *
 *   • Десктоп: лёгкий Popover (не модалка на весь экран — ТЗ §6);
 *   • Мобильные: bottom-sheet (Sheet side="bottom" — ТЗ §6).
 *
 * Состояния триггера (ТЗ §3.1):
 *   city        → иконка геолокации + название + шеврон;
 *   detecting   → скелетон «Определяем…»;
 *   не выбран   → «Выберите город».
 *
 * Гидрация: город подставляется ПОСЛЕ монтирования из cookie (fallback —
 * localStorage-город «нет сети»), поэтому SSR и первый клиентский рендер
 * совпадают — ноль гидрационных ошибок; смещение ширины триггера после
 * гидрации ограничено truncate и не создаёт значимого CLS.
 */
"use client";

import { useEffect, useState } from "react";
import { MapPin, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { useCityStore } from "@/lib/city-store";
import { useCurrentCity } from "@/hooks/use-city";
import { CitySelectorContent } from "@/components/layout/city-selector-content";

export function CitySelector() {
  const { city, isDetecting } = useCurrentCity();
  const [mounted, setMounted] = useState(false);
  const selectorOpen = useCityStore((s) => s.selectorOpen);
  const setSelectorOpen = useCityStore((s) => s.setSelectorOpen);
  const isMobile = useIsMobile();

  // ТЗ §4.4: сохранённый город подставляем ПОСЛЕ монтирования (из cookie,
  // fallback — localStorage) — SSR и первый рендер совпадают, без гидрационных
  // ошибок; вызов идемпотентен.
  useEffect(() => {
    useCityStore.getState().initFromCookies();
    setMounted(true);
  }, []);

  // Shared city state can change while a streamed boundary is still hydrating
  // (CityConfirmBanner starts detection in its own effect). Keep the SSR and
  // first client tree structurally identical, then reveal the live state.
  const hydratedCity = mounted ? city : null;
  const showDetecting = mounted && isDetecting;
  const label = hydratedCity ? hydratedCity.name : "Выберите город";

  return (
    <>
      {/* Десктоп-триггер */}
      <Popover open={!isMobile && selectorOpen} onOpenChange={setSelectorOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="hidden md:flex gap-1.5 text-sm text-muted-foreground hover:text-foreground px-2 h-9"
            aria-label={hydratedCity ? `Ваш город: ${hydratedCity.name}. Изменить` : "Выбрать город"}
          >
            <MapPin className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
            {showDetecting && !hydratedCity ? (
              <Skeleton className="h-4 w-24" aria-label="Определяем город" />
            ) : (
              <span className="max-w-[150px] truncate" suppressHydrationWarning>
                {label}
              </span>
            )}
            <ChevronDown className="h-3.5 w-3.5 opacity-60 shrink-0" aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-80 p-0" align="start">
          <div className="p-3 border-b">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
              <span className="font-semibold text-sm">Ваш город</span>
            </div>
          </div>
          <CitySelectorContent />
        </PopoverContent>
      </Popover>

      {/* Мобильный триггер (иконка + короткое название — ТЗ §3.1) */}
      <Sheet open={!!isMobile && selectorOpen} onOpenChange={setSelectorOpen}>
        <SheetTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="md:hidden flex gap-1 text-sm text-muted-foreground hover:text-foreground px-1.5 h-11 min-w-11"
            aria-label={hydratedCity ? `Ваш город: ${hydratedCity.name}. Изменить` : "Выбрать город"}
          >
            <MapPin className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
            {showDetecting && !hydratedCity ? (
              <Skeleton className="h-4 w-14" aria-label="Определяем город" />
            ) : (
              <span className="max-w-[56px] sm:max-w-[80px] truncate" suppressHydrationWarning>
                {label}
              </span>
            )}
          </Button>
        </SheetTrigger>
        <SheetContent side="bottom" className="h-[70vh] p-0 rounded-t-xl">
          <SheetHeader className="p-4 border-b">
            <SheetTitle className="flex items-center gap-2 text-base">
              <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
              Выберите город
            </SheetTitle>
          </SheetHeader>
          <CitySelectorContent />
        </SheetContent>
      </Sheet>
    </>
  );
}
