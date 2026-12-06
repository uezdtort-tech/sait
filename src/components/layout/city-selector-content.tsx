/**
 * city-selector-content.tsx — общее содержимое селектора города
 * (ТЗ «Город-селектор», §2.3): поиск с автодополнением, «Определить
 * автоматически», крупные города, недавние. Используется и в десктоп-поповере,
 * и в мобильном bottom-sheet (CitySelector).
 */
"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MapPin, Navigation, Search, Check, Loader2, SearchX, Star } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentCity, useChangeCity, useDetectCity } from "@/hooks/use-city";
import type { City, CityWithCount, CitiesSearchResponse, MajorCitiesResponse } from "@/types/city";

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    return (await resp.json()) as T;
  } catch {
    return null;
  }
}

export function CitySelectorContent({ onSelect }: { onSelect?: () => void }) {
  const { city, recentCities } = useCurrentCity();
  const { changeCity } = useChangeCity();
  const { detect } = useDetectCity();

  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [detectingNow, setDetectingNow] = useState(false);

  // Мгновенный отклик поиска: дебаунс 250 мс (ТЗ §6)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  // Поиск городов (автодополнение от 1 символа — контракт /api/cities/search)
  const searchQuery = useQuery({
    queryKey: ["cities", "search", debounced],
    queryFn: () => fetchJson<CitiesSearchResponse>(`/api/cities/search?q=${encodeURIComponent(debounced)}&limit=10`),
    enabled: debounced.length >= 1,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
  });

  // Крупные города (с числом кондитеров)
  const majorQuery = useQuery({
    queryKey: ["cities", "major"],
    queryFn: () => fetchJson<MajorCitiesResponse>("/api/cities/major?limit=20"),
    staleTime: 5 * 60_000,
  });

  // Избранные локации покупателя (указание владельца 2026-12): 401/пусто —
  // секция просто не показывается
  const favoritesQuery = useQuery({
    queryKey: ["cities", "favorites"],
    queryFn: () =>
      fetchJson<{ favorites: Array<{ city: { id: string; name: string; slug: string; region: string | null; latitude: number | null; longitude: number | null } | null }> }>(
        "/api/profile/favorite-cities"
      ),
    staleTime: 60_000,
    retry: false,
  });

  const searchResults = useMemo<City[]>(() => searchQuery.data?.data ?? [], [searchQuery.data]);
  const majorCities = useMemo<CityWithCount[]>(() => majorQuery.data?.data ?? [], [majorQuery.data]);
  // Избранные: к форме City (для renderCityRow), без дублей крупных
  const favoriteCities = useMemo<City[]>(() => {
    const rows = favoritesQuery.data?.favorites ?? [];
    const list: City[] = [];
    for (const row of rows) {
      if (!row.city) continue;
      if (majorCities.some((m) => m.id === row.city!.id)) continue;
      list.push({ ...row.city, isMajor: false });
    }
    return list.slice(0, 5);
  }, [favoritesQuery.data, majorCities]);

  // Недавние: исключаем дубли из «крупных»
  const recentOnly = useMemo(
    () => recentCities.filter((r) => !majorCities.some((m) => m.id === r.id)).slice(0, 5),
    [recentCities, majorCities]
  );

  const handleDetect = async () => {
    setDetectingNow(true);
    try {
      await detect();
    } finally {
      setDetectingNow(false);
    }
  };

  const select = (c: City) => {
    changeCity(c);
    setSearch("");
    onSelect?.();
  };

  const renderCityRow = (c: City, count?: number) => {
    const active = city?.id === c.id;
    return (
      <button
        key={`${c.id}-${c.slug}`}
        onClick={() => select(c)}
        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-sm transition-colors text-left ${
          active ? "bg-primary/10 text-primary font-medium" : "hover:bg-accent"
        }`}
        aria-current={active ? "true" : undefined}
      >
        <span className="flex items-center gap-2 min-w-0">
          {active ? <Check className="h-3.5 w-3.5 shrink-0" /> : <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
          <span className="truncate">{c.name}</span>
          {c.region && c.region !== c.name && (
            <span className="text-[11px] text-muted-foreground truncate hidden sm:inline">· {c.region}</span>
          )}
        </span>
        {typeof count === "number" && count > 0 && (
          <span className="text-[11px] text-muted-foreground shrink-0">{count} конд.</span>
        )}
      </button>
    );
  };

  const showSearchResults = debounced.length >= 1;
  const searching = showSearchResults && searchQuery.isPending;
  const noResults = showSearchResults && !searching && searchResults.length === 0;

  return (
    <div className="flex flex-col">
      {/* Поиск (автодополнение) */}
      <div className="p-3 border-b space-y-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск города…"
            className="pl-8 h-9"
            aria-label="Поиск города"
            autoComplete="off"
          />
        </div>
        <Button
          variant="outline"
          size="sm"
          className="w-full text-xs h-8"
          onClick={handleDetect}
          disabled={detectingNow}
        >
          {detectingNow ? (
            <Loader2 className="h-3 w-3 mr-1.5 animate-spin" />
          ) : (
            <Navigation className="h-3 w-3 mr-1.5" />
          )}
          Определить автоматически
        </Button>
      </div>

      {/* Списки */}
      <div className="p-2 overflow-y-auto max-h-80" role="listbox" aria-label="Города">
        {searching && (
          <div className="space-y-1.5 p-1.5">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-8 w-full rounded-md" />
            ))}
          </div>
        )}

        {noResults && (
          <div className="flex flex-col items-center gap-1.5 py-6 text-center text-muted-foreground">
            <SearchX className="h-5 w-5" aria-hidden="true" />
            <div className="text-sm">Город не найден</div>
            <div className="text-xs">Попробуйте изменить запрос или выберите из списка</div>
          </div>
        )}

        {showSearchResults && searchResults.length > 0 && (
          <div className="space-y-0.5" role="presentation">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-2.5 pt-1 pb-1">
              Найденные города
            </div>
            {searchResults.map((c) => renderCityRow(c))}
          </div>
        )}

        {!showSearchResults && (
          <>
            {/* Избранные локации покупателя (Мои локации из профиля) */}
            {favoriteCities.length > 0 && (
              <div className="space-y-0.5 mb-2" role="presentation">
                <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-2.5 pt-1 pb-1">
                  <Star className="h-3 w-3 text-primary" aria-hidden="true" />
                  Избранные
                </div>
                {favoriteCities.map((c) => renderCityRow(c))}
              </div>
            )}

            {/* Недавно выбранные */}
            {recentOnly.length > 0 && (
              <div className="space-y-0.5 mb-2" role="presentation">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-2.5 pt-1 pb-1">
                  Недавние
                </div>
                {recentOnly.map((c) => renderCityRow(c))}
              </div>
            )}

            {/* Крупные города */}
            <div className="space-y-0.5" role="presentation">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-2.5 pt-1 pb-1">
                Крупные города
              </div>
              {majorQuery.isPending
                ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-8 w-full rounded-md m-1.5" />)
                : majorCities.map((c) => renderCityRow(c, c.confectionersCount))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
