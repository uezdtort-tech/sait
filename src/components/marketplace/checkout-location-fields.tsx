"use client";

/**
 * CheckoutLocationFields — выбор города и адреса при оформлении заказа
 * из СОХРАНЁННЫХ локаций покупателя (указание владельца, 2026-12).
 *
 * Заменяет «голые» текстовые поля чекаута:
 *  - Город: Select из избранных локаций пользователя (user_favorite_cities)
 *    + крупных городов справочника; префилл — основная локация профиля
 *    (profiles.city) или текущий город город-селектора;
 *  - Адрес: input с ПОДСКАЗКАМИ DaData (/api/dadata/address-suggest)
 *    + быстрые чипы сохранённых адресов (addresses, 0001) —
 *    заказ можно оформить в своей локации и в любой выбранной.
 *
 * Данные: GET /api/profile/favorite-cities + GET /api/profile + GET /api/cities/major.
 * Все GET — безопасные методы (CSRF не требуется), auth по cookie-сессии.
 */

import * as React from "react";
import { Loader2, MapPin } from "lucide-react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { AddressSuggestInput, type AddressSuggestion } from "@/components/marketplace/address-suggest-input";

interface SavedAddress {
  id: string;
  text: string;
}

interface CheckoutLocationFieldsProps {
  city: string;
  onCityChange: (value: string) => void;
  address: string;
  onAddressChange: (value: string) => void;
  deliveryType: "delivery" | "pickup";
  /** Дефолтная локация город-селектора (zustand userCity) — для префилла */
  fallbackCity?: string | null;
  disabled?: boolean;
}

export function CheckoutLocationFields({
  city,
  onCityChange,
  address,
  onAddressChange,
  deliveryType,
  fallbackCity,
  disabled,
}: CheckoutLocationFieldsProps): React.JSX.Element {
  const [favorites, setFavorites] = React.useState<string[]>([]);
  const [majorCities, setMajorCities] = React.useState<string[]>([]);
  const [savedAddresses, setSavedAddresses] = React.useState<SavedAddress[]>([]);
  const [profileCity, setProfileCity] = React.useState<string | null>(null);
  const [defaultAddressText, setDefaultAddressText] = React.useState<string>("");
  const [loading, setLoading] = React.useState(true);
  const prefilledRef = React.useRef(false);

  React.useEffect(() => {
    let cancelled = false;
    async function load() {
      const [favRes, profileRes, majorRes] = await Promise.all([
        fetch("/api/profile/favorite-cities", { credentials: "include" }).catch(() => null),
        fetch("/api/profile", { credentials: "include" }).catch(() => null),
        fetch("/api/cities/major?limit=20", { credentials: "include" }).catch(() => null),
      ]);

      const favList: string[] = [];
      if (favRes?.ok) {
        const data = (await favRes.json().catch(() => null)) as {
          favorites?: Array<{ city: { name: string } | null }>;
        } | null;
        for (const f of data?.favorites ?? []) {
          if (f.city?.name && !favList.includes(f.city.name)) favList.push(f.city.name);
        }
      }

      let defaultAddressText = "";
      const addrList: SavedAddress[] = [];
      let pCity: string | null = null;
      if (profileRes?.ok) {
        const data = (await profileRes.json().catch(() => null)) as {
          profile?: {
            city?: string | null;
            default_delivery_address?: string | null;
          } | null;
          addresses?: Array<{ id: string; text: string; is_default?: boolean } | string>;
        } | null;
        pCity = data?.profile?.city || null;
        defaultAddressText = data?.profile?.default_delivery_address || "";
        for (const a of data?.addresses ?? []) {
          if (typeof a === "string") {
            addrList.push({ id: a, text: a });
          } else if (a?.text) {
            addrList.push({ id: a.id, text: a.text });
          }
        }
      }

      const majorList: string[] = [];
      if (majorRes?.ok) {
        const data = (await majorRes.json().catch(() => null)) as {
          data?: Array<{ name: string }>;
        } | null;
        for (const c of data?.data ?? []) {
          if (c.name && !majorList.includes(c.name)) majorList.push(c.name);
        }
      }

      if (cancelled) return;
      setFavorites(favList);
      setMajorCities(majorList);
      setSavedAddresses(addrList);
      setProfileCity(pCity);
      setDefaultAddressText(defaultAddressText);
      setLoading(false);
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  // Разовый префилл: основная локация профиля → город-селектор → дефолт;
  // адрес — default_delivery_address (если поле пустое)
  React.useEffect(() => {
    if (prefilledRef.current || loading) return;
    prefilledRef.current = true;
    if (!city) {
      onCityChange(profileCity || fallbackCity || "");
    }
    if (!address && defaultAddressText) {
      onAddressChange(defaultAddressText);
    }
  }, [loading, profileCity, fallbackCity, city, address, defaultAddressText, onCityChange, onAddressChange]);

  // Варианты города: избранное сверху, затем крупные, затем текущие значения
  const cityOptions = React.useMemo(() => {
    const out: Array<{ name: string; favorite: boolean }> = [];
    for (const name of favorites) out.push({ name, favorite: true });
    for (const name of majorCities) {
      if (!out.some((o) => o.name.toLowerCase() === name.toLowerCase())) {
        out.push({ name, favorite: false });
      }
    }
    for (const extra of [profileCity, fallbackCity, city]) {
      const name = typeof extra === "string" ? extra.trim() : "";
      if (name && !out.some((o) => o.name.toLowerCase() === name.toLowerCase())) {
        out.push({ name, favorite: false });
      }
    }
    return out;
  }, [favorites, majorCities, profileCity, fallbackCity, city]);

  // Выбор подсказки DaData: подставляем полный адрес; если город подсказки
  // есть в справочнике чекаута — синхронизируем Select города
  const handleAddressPick = React.useCallback(
    (s: AddressSuggestion) => {
      if (s.city) {
        const match = cityOptions.find(
          (o) => o.name.toLowerCase() === s.city!.toLowerCase()
        );
        if (match && match.name !== city) onCityChange(match.name);
      }
    },
    [cityOptions, city, onCityChange]
  );

  return (
    <div className="space-y-3">
      <div>
        <Label htmlFor="checkout-city">Город получения *</Label>
        {loading ? (
          <div className="flex items-center gap-2 h-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Загружаем ваши локации…
          </div>
        ) : (
          <Select value={city} onValueChange={onCityChange} disabled={disabled}>
            <SelectTrigger id="checkout-city" className="w-full" aria-required="true">
              <SelectValue placeholder="Выберите город" />
            </SelectTrigger>
            <SelectContent className="max-h-64">
              {cityOptions.map((opt) => (
                <SelectItem key={opt.name} value={opt.name}>
                  <span className="flex items-center gap-2">
                    {opt.favorite && (
                      <MapPin className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                    )}
                    {opt.name}
                    {opt.favorite && (
                      <span className="text-[10px] text-muted-foreground">в избранном</span>
                    )}
                  </span>
                </SelectItem>
              ))}
              {cityOptions.length === 0 && (
                <SelectItem value="Москва" disabled>
                  Справочник городов недоступен — укажите город текстом в комментарии
                </SelectItem>
              )}
            </SelectContent>
          </Select>
        )}
        <p className="text-[11px] text-muted-foreground mt-1">
          Свои локации добавляются в профиле — раздел «Мои локации».
        </p>
      </div>

      {deliveryType === "delivery" && (
        <div>
          <Label htmlFor="checkout-address">Адрес доставки *</Label>
          <AddressSuggestInput
            id="checkout-address"
            value={address}
            onChange={onAddressChange}
            onPick={handleAddressPick}
            placeholder="Улица, дом, квартира — начните вводить для подсказок"
            autoComplete="street-address"
            aria-required={true}
            cityFilter={city || null}
            disabled={disabled}
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            Точные адреса подсказывает DaData — выберите из списка, чтобы не ошибиться
          </p>
          {savedAddresses.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {savedAddresses.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onAddressChange(a.text)}
                  disabled={disabled}
                  className="text-xs"
                  title="Подставить сохранённый адрес"
                >
                  <Badge
                    variant={address === a.text ? "default" : "secondary"}
                    className="max-w-[220px] truncate cursor-pointer"
                  >
                    <MapPin className="h-3 w-3 mr-1 shrink-0" aria-hidden="true" />
                    {a.text}
                  </Badge>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
