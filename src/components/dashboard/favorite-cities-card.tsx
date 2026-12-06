"use client";

/**
 * FavoriteCitiesCard — «Мои локации» в профиле покупателя.
 *
 * Указание владельца (2026-12): покупатель заказывает «как в своей локации,
 * так и в нескольких выбранных» — возможность добавлять и удалять локации
 * в своём избранном и профиле поиска.
 *
 * Функции:
 *  - список избранных локаций (GET /api/profile/favorite-cities, таблица
 *    user_favorite_cities 0095, RLS — только свои);
 *  - добавление через поиск по справочнику городов (GET /api/cities/search —
 *    транслит/сокращения/fuzzy) с дебаунсом 300 мс;
 *  - удаление локации (DELETE ?id=);
 *  - «Сделать основной» — PATCH /api/profile { city } (основная локация
 *    профиля = дефолтная в городе-селекторе и чекауте).
 *
 * Данные после F5 не пропадают: всё хранится в БД, не в сторе.
 */

import * as React from "react";
import { Check, Loader2, MapPin, Plus, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { csrfFetch } from "@/lib/api-client";
import { toast } from "sonner";
import type { City } from "@/types/city";

interface FavoriteItem {
  id: string;
  city: {
    id: string;
    name: string;
    slug: string;
    region: string | null;
    latitude: number | null;
    longitude: number | null;
    isMajor: boolean | null;
  };
}

interface FavoriteCitiesCardProps {
  /** Основная локация профиля (profiles.city) — помечается звёздочкой */
  primaryCity?: string | null;
  /** Обновить основную локацию в глобальном сторе после PATCH */
  onPrimaryCityChange?: (city: string) => void;
}

export function FavoriteCitiesCard({
  primaryCity,
  onPrimaryCityChange,
}: FavoriteCitiesCardProps): React.JSX.Element {
  const [favorites, setFavorites] = React.useState<FavoriteItem[] | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<City[]>([]);
  const [searching, setSearching] = React.useState(false);
  const [showResults, setShowResults] = React.useState(false);
  const [addingId, setAddingId] = React.useState<string | null>(null);
  const [removingId, setRemovingId] = React.useState<string | null>(null);
  const [settingPrimary, setSettingPrimary] = React.useState<string | null>(null);

  const loadFavorites = React.useCallback(async () => {
    try {
      const res = await csrfFetch("/api/profile/favorite-cities");
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { favorites?: FavoriteItem[] };
      setFavorites(data.favorites ?? []);
    } catch {
      setFavorites([]);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadFavorites();
  }, [loadFavorites]);

  // Поиск городов — дебаунс 300 мс, из справочника (транслит/сокращения на бэке)
  React.useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await csrfFetch(`/api/cities/search?q=${encodeURIComponent(q)}&limit=6`);
        if (res.ok) {
          const data = (await res.json()) as { data?: City[] };
          setResults(data.data ?? []);
        } else {
          setResults([]);
        }
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  async function addCity(city: City) {
    if (addingId) return;
    setAddingId(city.id);
    try {
      const res = await csrfFetch("/api/profile/favorite-cities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cityId: city.id }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string; duplicate?: boolean } | null;
      if (!res.ok) {
        toast.error(data?.error || "Не удалось добавить локацию");
        return;
      }
      toast.success(data?.duplicate ? `${city.name} уже в избранном` : `${city.name} добавлен в локации`);
      setQuery("");
      setResults([]);
      setShowResults(false);
      await loadFavorites();
    } catch {
      toast.error("Ошибка сети — попробуйте ещё раз");
    } finally {
      setAddingId(null);
    }
  }

  async function removeCity(item: FavoriteItem) {
    if (removingId) return;
    setRemovingId(item.id);
    // Optimistic: удаляем из списка сразу (возвращаем при ошибке)
    const prev = favorites;
    setFavorites((f) => (f ?? []).filter((x) => x.id !== item.id));
    try {
      const res = await csrfFetch(`/api/profile/favorite-cities?id=${encodeURIComponent(item.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error();
      toast.success(`${item.city.name} удалён из локаций`);
    } catch {
      setFavorites(prev ?? []);
      toast.error("Не удалось удалить локацию");
    } finally {
      setRemovingId(null);
    }
  }

  async function makePrimary(cityName: string) {
    if (settingPrimary) return;
    setSettingPrimary(cityName);
    try {
      const res = await csrfFetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ city: cityName }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        toast.error(data?.error || "Не удалось назначить основную локацию");
        return;
      }
      toast.success(`Основная локация — ${cityName}`);
      onPrimaryCityChange?.(cityName);
    } catch {
      toast.error("Ошибка сети — попробуйте ещё раз");
    } finally {
      setSettingPrimary(null);
    }
  }

  return (
    <Card className="p-5 space-y-4">
      <h3 className="font-semibold flex items-center gap-2">
        <Star className="h-5 w-5 text-primary" />
        Мои локации
      </h3>
      <Separator />
      <p className="text-xs text-muted-foreground">
        Города для быстрого заказа: оформляйте заказы в своей локации и любых выбранных городах —
        они появятся в город-селекторе и при оформлении заказа.
      </p>

      <div className="space-y-2" aria-live="polite">
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Загружаем локации…
          </div>
        ) : (favorites ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground py-1">
            Избранных локаций пока нет — добавьте города ниже.
          </p>
        ) : (
          (favorites ?? []).map((item) => {
            const isPrimary =
              primaryCity && item.city.name.toLowerCase() === primaryCity.toLowerCase();
            return (
              <div
                key={item.id}
                className="flex items-center gap-2 p-3 border border-border rounded"
              >
                <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="flex-1 min-w-0 text-sm">
                  {item.city.name}
                  {item.city.region ? (
                    <span className="text-muted-foreground"> · {item.city.region}</span>
                  ) : null}
                  {isPrimary && (
                    <span className="ml-2 inline-flex items-center rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                      основная
                    </span>
                  )}
                </span>
                {!isPrimary && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => makePrimary(item.city.name)}
                    disabled={settingPrimary !== null}
                    title="Сделать основной локацией профиля"
                  >
                    {settingPrimary === item.city.name ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Check className="h-4 w-4" />
                    )}
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => removeCity(item)}
                  disabled={removingId !== null}
                  title="Удалить из локаций"
                >
                  {removingId === item.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4 text-destructive" />
                  )}
                </Button>
              </div>
            );
          })
        )}
      </div>

      {/* Добавление: поиск по справочнику городов */}
      <div className="space-y-2">
        <div className="relative">
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShowResults(true);
            }}
            onFocus={() => setShowResults(true)}
            onBlur={() => setTimeout(() => setShowResults(false), 150)}
            placeholder="Найти город (Казань, спб, kazan…)"
            aria-label="Поиск города для добавления"
            maxLength={100}
          />
          {searching && (
            <Loader2 className="h-4 w-4 animate-spin absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          )}
          {showResults && results.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1 z-10 rounded-md border border-border bg-popover shadow-md max-h-56 overflow-y-auto">
              {results.map((city) => (
                <button
                  key={city.id}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-sm text-left hover:bg-accent"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => addCity(city)}
                  disabled={addingId !== null}
                >
                  <span className="min-w-0 truncate">
                    {city.name}
                    {city.region ? <span className="text-muted-foreground"> · {city.region}</span> : null}
                  </span>
                  {addingId === city.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                  ) : (
                    <Plus className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
