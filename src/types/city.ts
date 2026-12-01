/**
 * city.ts — типы API городов и геолокации (контракт владельца v1.0,
 * «Город-селектор в шапке»). Используется и на клиенте, и на сервере.
 *
 * Конвенция ответов проекта (для этих роутов): универсальная обёртка
 *   { data: T; meta?: ...; error?: { code, message } }
 */

/**
 * Базовая сущность города (public.cities, миграция 0090)
 */
export interface City {
  id: string;
  name: string;
  slug: string;
  region: string | null;
  latitude: number | null;
  longitude: number | null;
  isMajor: boolean;
  /**
   * Аддитивное поле порядка вывода (крупные города — порядок населённости,
   * остальные 200+). В контракте API не обязателен; используется бэкендом
   * для сортировки селектора.
   */
  sortOrder?: number;
}

/**
 * Город с расстоянием до центра (км) — reverse geocoding
 */
export interface CityWithDistance extends City {
  distance: number;
}

/**
 * Универсальная пагинация
 */
export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

/**
 * Параметры пагинации (query)
 */
export interface PaginationParams {
  page?: number;
  limit?: number;
}

/**
 * Стандартная обёртка ответа API
 */
export interface ApiResponse<T> {
  data: T;
  meta?: Record<string, unknown>;
  error?: {
    code: string;
    message: string;
  };
}

/**
 * Ответ с пагинацией
 */
export interface PaginatedResponse<T> extends ApiResponse<T[]> {
  meta: PaginationMeta & Record<string, unknown>;
}

// ======================
// 1. GET /api/cities/search
// ======================
export interface CitiesSearchParams extends PaginationParams {
  q: string;
}

export interface CitiesSearchMeta extends PaginationMeta {
  query: string;
}

export type CitiesSearchResponse = PaginatedResponse<City> & {
  meta: CitiesSearchMeta;
};

// ======================
// 2. GET /api/cities/major
// ======================
// Фикс (аудит 2026-12-02): роут реально возвращает CityWithCount
// (аддитивное confectionersCount, см. api/cities/major/route.ts) —
// раньше тип был PaginatedResponse<City> и ломал типизацию селектора.
export type MajorCitiesResponse = PaginatedResponse<CityWithCount>;

// ======================
// 3. GET /api/geo/ip
// ======================
export type GeoConfidence = "high" | "medium" | "low" | "none";

export interface GeoIpSuccess {
  city: City;
  source: "ip";
  confidence: Exclude<GeoConfidence, "none">;
}

export interface GeoIpFallback {
  city: null;
  source: "ip";
  confidence: "none";
  fallback: Pick<City, "id" | "name" | "slug">;
}

export type GeoIpData = GeoIpSuccess | GeoIpFallback;
export type GeoIpResponse = ApiResponse<GeoIpData>;

// ======================
// 4. POST /api/geo/reverse
// ======================
export interface ReverseGeoBody {
  latitude: number;
  longitude: number;
}

export interface ReverseGeoSuccess {
  city: City;
  distance?: number;
  source: "geolocation";
}

export interface ReverseGeoNearest {
  city: null;
  nearest: CityWithDistance;
  source: "geolocation";
}

export type ReverseGeoData = ReverseGeoSuccess | ReverseGeoNearest;
export type ReverseGeoResponse = ApiResponse<ReverseGeoData>;

// ======================
// Клиентские типы
// ======================

/**
 * То, что храним в localStorage / cookie (ТЗ §3.3 — три cookie selected_city_*)
 */
export interface StoredCity {
  id: string;
  name: string;
  slug: string;
}

/**
 * Источник города в сторе: сохранённый / геолокация / IP / ручной выбор
 */
export type CitySource = "storage" | "geo" | "ip" | "manual" | null;

/**
 * Дескриптор состояния города клиента (Zustand useCityStore)
 */
export interface CityClientState {
  city: City | null;
  isLoading: boolean;
  isDetected: boolean;
  source: CitySource;
  error: string | null;
}

/**
 * Город + число верифицированных кондитеров, обслуживающих его
 * (аддитивное поле /api/cities/major для показа в селекторе)
 */
export interface CityWithCount extends City {
  confectionersCount: number;
}

export type MajorCitiesData = CityWithCount[];
