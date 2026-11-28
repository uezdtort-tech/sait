/**
 * cities.ts — общий хелпер сущности City (ТЗ «Город-селектор в шапке»).
 *
 * Чистые функции без серверных зависимостей — безопасно импортировать
 * и из API-роутов, и из клиентских компонентов.
 *
 * Содержит:
 *   - алиас CityRef = City из src/types/city.ts (контракт API владельца)
 *   - FALLBACK_CITY (Москва) — когда определить город не удалось
 *   - translitToCyrillic() — поиск городов латиницей («kazan» → «казан…»)
 *   - levenshtein() — мягкая поддержка опечаток (fuzzy-fallback поиска)
 *   - haversineKm() — обратное геокодирование по ближайшему городу
 *   - normalizeCityRow() — приведение строки из public.cities к City
 */
import type { City } from "@/types/city";

/** Алиас контракта API — единый тип города во всех слоях. */
export type CityRef = City;

/** Fallback по ТЗ §3.2: если определить город не удалось — Москва. */
export const FALLBACK_CITY: City = {
  id: "city_moscow",
  name: "Москва",
  slug: "moskva",
  region: "Москва",
  latitude: 55.7558,
  longitude: 37.6173,
  isMajor: true,
};

// ---------------------------------------------------------------------------
// Транслит: латиница → кириллица (для поиска «kazan», «spb», «moskva»).
// Полное покрытие английских букв/сочетаний, порядок — от длинных к коротким.
// ---------------------------------------------------------------------------
const TRANSLIT_RU: Array<[string, string]> = [
  ["shch", "щ"], ["tch", "ч"], ["zh", "ж"], ["kh", "х"], ["ts", "ц"],
  ["ch", "ч"], ["sh", "ш"], ["sch", "щ"], ["yu", "ю"], ["yu", "ю"],
  ["ya", "я"], ["ja", "я"], ["ju", "ю"], ["yo", "ё"], ["ee", "ий"],
  ["iy", "ий"], ["iy", "ый"], ["a", "а"], ["b", "б"], ["v", "в"],
  ["g", "г"], ["d", "д"], ["e", "е"], ["z", "з"], ["i", "и"],
  ["j", "й"], ["k", "к"], ["l", "л"], ["m", "м"], ["n", "н"],
  ["o", "о"], ["p", "п"], ["r", "р"], ["s", "с"], ["t", "т"],
  ["u", "у"], ["f", "ф"], ["h", "х"], ["c", "к"], ["w", "в"],
  ["x", "кс"], ["y", "ы"], ["q", "к"], ["'", ""], ["''", ""],
];

/**
 * «kazan» → «казан», «moskva» → «москва», «nizhniy-novgorod» → «нижний новгород».
 * Жадное сканирование: на каждой позиции берём самое длинное совпадение.
 */
export function translitToCyrillic(input: string): string {
  const lower = input.toLowerCase();
  let out = "";
  let i = 0;
  while (i < lower.length) {
    let matched = false;
    for (const [lat, cyr] of TRANSLIT_RU) {
      if (lower.startsWith(lat, i)) {
        out += cyr;
        i += lat.length;
        matched = true;
        break;
      }
    }
    if (!matched) {
      out += lower[i];
      i += 1;
    }
  }
  return out;
}

/** Есть ли в строке латинские буквы. */
export function hasLatin(input: string): boolean {
  return /[a-z]/i.test(input);
}

/**
 * Расстояние Левенштейна с отсечкой (cap): если превышен max —
 * возвращаем max + 1 (быстрый fuzzy-порог для поиска по опечаткам).
 */
export function levenshtein(a: string, b: string, max = 3): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > max) return max + 1; // ранний выход: вся строка хуже порога
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

/** Расстояние между координатами, км (округление до 0.1). */
export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

/**
 * Приведение строки public.cities к CityRef. Таблица создаётся миграцией
 * 0090 с camelCase-колонками; supabase-js возвращает их как есть.
 */
export function normalizeCityRow(row: Record<string, unknown>): CityRef {
  return {
    id: String(row.id ?? ""),
    name: String(row.name ?? ""),
    slug: String(row.slug ?? ""),
    region: (row.region as string | null) ?? null,
    latitude: typeof row.latitude === "number" ? row.latitude : null,
    longitude: typeof row.longitude === "number" ? row.longitude : null,
    isMajor: row.isMajor === true,
  };
}

/** Приватный/loopback IP — геолокация по нему невозможна (fallback). */
export function isPrivateIp(ip: string): boolean {
  if (!ip) return true;
  const v = ip.toLowerCase();
  if (v === "unknown") return true;
  if (v === "::1" || v === "localhost" || v.startsWith("fe80:") || v.startsWith("fc") || v.startsWith("fd")) return true;
  if (v.startsWith("127.") || v.startsWith("10.") || v.startsWith("192.168.")) return true;
  if (v.startsWith("172.")) {
    const second = parseInt(v.split(".")[1] || "0", 10);
    if (second >= 16 && second <= 31) return true;
  }
  if (v.startsWith("169.254.")) return true;
  return false;
}

/**
 * Санитизация пользовательского запроса перед подстановкой в PostgREST
 * .or()-строку: запятые и скобки — служебные символы фильтра, проценты и
 * подчёркивания — wildcards ILIKE. Оставляем буквы/цифры/пробелы/дефис/точку.
 */
export function sanitizeCityQuery(q: string): string {
  return q.replace(/[^\p{L}\p{N}\s.\-]/gu, " ").replace(/\s+/g, " ").trim();
}

/** Экранирование ILIKE-wildcards в значении. */
export function escapeIlike(v: string): string {
  return v.replace(/[%_]/g, (m) => `\\${m}`);
}

// ---------------------------------------------------------------------------
// Общепринятые сокращения городов («спб», «мск», «нск»…) — подстрочный и
// fuzzy-поиск их не берёт (слишком короткие/не похожи), поэтому явный словарь.
// Латинские варианты тоже здесь: транслит «spb» даёт «спв» и не попадает.
// ---------------------------------------------------------------------------
const CITY_ABBREV: Record<string, string> = {
  "спб": "санкт-петербург",
  "питер": "санкт-петербург",
  "spb": "санкт-петербург",
  "мск": "москва",
  "msk": "москва",
  "нск": "новосибирск",
  "nsk": "новосибирск",
  "екб": "екатеринбург",
  "ект": "екатеринбург",
  "екат": "екатеринбург",
  "нн": "нижний новгород",
  "nn": "нижний новгород",
  "крд": "краснодар",
  "krd": "краснодар",
};

/**
 * «спб» → «санкт-петербург», «spb» → «санкт-петербург» и т.п.
 * null — запрос не является известным сокращением.
 */
export function resolveCityAbbrev(q: string): string | null {
  const key = q.toLowerCase().replace(/\s+/g, "");
  return CITY_ABBREV[key] ?? null;
}
