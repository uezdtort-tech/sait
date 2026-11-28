/**
 * city.ts — Zod-схемы для API городов и геолокации (контракт владельца v1.0).
 *
 *   • /api/cities/search  — q обязателен (>= 1 символа), пагинация page/limit;
 *   • /api/cities/major   — только пагинация;
 *   • /api/geo/reverse    — валидные координаты (lat -90..90, lng -180..180).
 */
import { z } from "zod";

/** Универсальные параметры пагинации */
export const paginationParamsSchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
});

/** Сущность города (строка public.cities) */
export const citySchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  region: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  isMajor: z.boolean(),
});

/** GET /api/cities/search */
export const citiesSearchParamsSchema = paginationParamsSchema.extend({
  q: z.string().min(1, "Query is required").max(100),
});

/** GET /api/cities/major */
export const majorCitiesParamsSchema = paginationParamsSchema.extend({
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

/** POST /api/geo/reverse */
export const reverseGeoBodySchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

/** Подсчёт метаданных пагинации (контракт владельца, пример на бэкенде) */
export function createPaginationMeta(
  total: number,
  page: number,
  limit: number
): {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
} {
  const totalPages = Math.ceil(total / limit) || 1;
  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };
}
