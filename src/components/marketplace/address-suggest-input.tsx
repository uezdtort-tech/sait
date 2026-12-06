"use client";

/**
 * AddressSuggestInput — текстовый input адреса с подсказками DaData
 * (Suggestions Address API через серверный прокси /api/dadata/address-suggest).
 *
 * Поведение:
 *  - Debounce 350 мс на ввод; запрос только при ≥2 символах;
 *  - Клавиатура: ↑/↓ — навигация, Enter — выбрать, Escape — закрыть;
 *  - Деградация: если DaData не настроена (configured:false) или сеть
 *    недоступна — поле работает как обычный текстовый input;
 *  - cityFilter — необязательная локация: подсказки приоритетно внутри неё;
 *  - onPick — колбэк выбора подсказки (родитель решает, что делать:
 *    подставить адрес, обновить город, сохранить координаты и т.п.).
 *
 * Квота DaData (free tier 10k/день) защищена: debounce на клиенте +
 * rate limit по IP + TTL-кэш на сервере.
 */

import * as React from "react";
import { Loader2, MapPin } from "lucide-react";
import { Input } from "@/components/ui/input";
import { csrfFetch } from "@/lib/api-client";

export interface AddressSuggestion {
  value: string;
  unrestrictedValue: string;
  postalCode?: string;
  city?: string;
  street?: string;
  house?: string;
  flat?: string;
  lat?: number;
  lng?: number;
}

interface AddressSuggestInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  /** Выбор подсказки пользователем (клик или Enter) */
  onPick?: (suggestion: AddressSuggestion) => void;
  placeholder?: string;
  disabled?: boolean;
  autoComplete?: string;
  required?: boolean;
  "aria-required"?: boolean;
  /** Город-фильтр подсказок (текущая локация пользователя) */
  cityFilter?: string | null;
  className?: string;
}

export function AddressSuggestInput({
  id,
  value,
  onChange,
  onPick,
  placeholder,
  disabled,
  autoComplete,
  required,
  cityFilter,
  className,
  ...rest
}: AddressSuggestInputProps): React.JSX.Element {
  const [suggestions, setSuggestions] = React.useState<AddressSuggestion[]>([]);
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [highlight, setHighlight] = React.useState(-1);
  const suggestionsOffRef = React.useRef(false); // configured:false от сервера
  const cacheRef = React.useRef(new Map<string, AddressSuggestion[]>());
  const debounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrapRef = React.useRef<HTMLDivElement | null>(null);
  const listId = React.useId();

  // Очистка таймера при размонтировании
  React.useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  // Закрытие по клику вне
  React.useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const fetchSuggestions = React.useCallback(async (query: string) => {
    const key = `${query.toLowerCase()}|${cityFilter || ""}`;
    const cached = cacheRef.current.get(key);
    if (cached) {
      setSuggestions(cached);
      setOpen(cached.length > 0);
      setHighlight(-1);
      return;
    }

    setLoading(true);
    try {
      // csrfFetch: на POST-мутации middleware требует x-csrf-token при активной
      // cookie-сессии (double-submit). Для гостей csrfFetch работает как обычный fetch.
      const res = await csrfFetch("/api/dadata/address-suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          count: 8,
          ...(cityFilter ? { city: cityFilter } : {}),
        }),
      });
      if (!res.ok) {
        setSuggestions([]);
        setOpen(false);
        return;
      }
      const data = (await res.json()) as { suggestions?: AddressSuggestion[]; configured?: boolean };
      if (data.configured === false) {
        // DaData не настроена — больше не тратим запросы
        suggestionsOffRef.current = true;
        setSuggestions([]);
        setOpen(false);
        return;
      }
      const list = data.suggestions || [];
      if (cacheRef.current.size > 100) cacheRef.current.clear();
      cacheRef.current.set(key, list);
      setSuggestions(list);
      setOpen(list.length > 0);
      setHighlight(-1);
    } catch {
      setSuggestions([]);
      setOpen(false);
    } finally {
      setLoading(false);
    }
  }, [cityFilter]);

  const handleChange = (next: string) => {
    onChange(next);
    if (suggestionsOffRef.current) return; // подсказки отключены сервером
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const trimmed = next.trim();
    if (trimmed.length < 2) {
      setOpen(false);
      setSuggestions([]);
      return;
    }
    debounceRef.current = setTimeout(() => void fetchSuggestions(trimmed), 350);
  };

  const pick = (s: AddressSuggestion) => {
    setOpen(false);
    setHighlight(-1);
    // Подставляем полное значение адреса (с городом и индексом — как в ЕГРЮЛ/почтовых реестрах)
    onChange(s.unrestrictedValue);
    onPick?.(s);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || suggestions.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => (h + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => (h <= 0 ? suggestions.length - 1 : h - 1));
    } else if (e.key === "Enter" && highlight >= 0 && highlight < suggestions.length) {
      e.preventDefault();
      pick(suggestions[highlight]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div ref={wrapRef} className={`relative ${className || ""}`}>
      <div className="relative">
        <Input
          id={id}
          value={value}
          onChange={(e) => handleChange(e.target.value)}
          onFocus={() => {
            if (suggestions.length > 0 && value.trim().length >= 2) setOpen(true);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => {
            // Небольшая задержка, чтобы клик по подсказке успел сработать
            setTimeout(() => setOpen(false), 150);
          }}
          placeholder={placeholder}
          disabled={disabled}
          autoComplete={autoComplete}
          required={required}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          {...rest}
        />
        {loading && (
          <Loader2
            className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground animate-spin pointer-events-none"
            aria-hidden="true"
          />
        )}
      </div>

      {open && suggestions.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-50 w-full mt-1 max-h-64 overflow-y-auto rounded-md border border-border bg-background shadow-md"
        >
          {suggestions.map((s, i) => (
            <li key={`${s.unrestrictedValue}-${i}`} role="option" aria-selected={i === highlight}>
              <button
                type="button"
                onClick={() => pick(s)}
                onMouseEnter={() => setHighlight(i)}
                className="w-full flex items-start gap-2 px-3 py-2 text-left text-sm hover:bg-accent focus:bg-accent focus:outline-none"
              >
                <MapPin className="h-3.5 w-3.5 mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block truncate">{s.value}</span>
                  {s.postalCode && (
                    <span className="block text-[11px] text-muted-foreground">индекс {s.postalCode}</span>
                  )}
                </span>
              </button>
            </li>
          ))}
          <li aria-hidden="true" className="border-t border-border px-3 py-1 text-[10px] text-muted-foreground">
            Подсказки адресов: DaData
          </li>
        </ul>
      )}
    </div>
  );
}
