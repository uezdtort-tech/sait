/**
 * search-fallback.ts — Postgres-движок поиска каталога (первичный путь при
 * отсутствии/недоступности Meilisearch).
 *
 * Почему именно так (решение 2026-12-15):
 *  - Каталог проекта 300–800 SKU на ближайшие 2 года — Postgres FTS + trigram
 *    полностью закрывают потребность (p95 в единицах мс на GIN-индексах).
 *  - Русская морфология: to_tsvector/websearch_to_tsquery с конфигом 'russian'
 *    («конфеты → конфету») из коробки; Meili стемминга для русского не имеет.
 *  - Опечатки: `title % query` (pg_trgm, тот же приём, что в RPC search_products,
 *    миграция 0003).
 *
 * Соответствие фильтров /api/search (контракт сериализован в ProductSearchDocument):
 *  - isPopular  → products.is_featured
 *  - isNew      → products.created_at в пределах 30 дней
 *  - isHit      → products.sales_count > 0
 *  - category   → product_categories.slug
 *  - city       → confectioners."city" (денормализация как в Meili-документе)
 *  - min/maxPrice → сравнение с products.price в том же масштабе, что в колонке
 *
 * Ошибки БД пробрасываются наверх: роут решает 503-ответ (оба движка недоступны).
 */
import { getPool } from "@/lib/postgrest/pool";
import type { ProductSearchDocument, SearchResult } from "@/lib/meilisearch";

export type PostgresSearchOptions = {
  category?: string;
  confectionerId?: string;
  city?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  isPopular?: boolean;
  isNew?: boolean;
  isHit?: boolean;
  sort?: "price:asc" | "price:desc" | "rating:desc" | "createdAt:desc";
  limit?: number;
  offset?: number;
};

/** Whitelist сортировок — только фиксированные SQL-фрагменты, без инъекций. */
const ORDER_BY: Record<NonNullable<PostgresSearchOptions["sort"]>, string> = {
  "price:asc": "price ASC NULLS LAST",
  "price:desc": "price DESC NULLS LAST",
  "rating:desc": "rating_average DESC NULLS LAST",
  "createdAt:desc": "created_at DESC",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NEW_PRODUCT_WINDOW_DAYS = 30;

/**
 * Поиск товаров в Postgres: русский FTS + trigram + ILIKE, фильтры на уровне SQL,
 * точная пагинация (COUNT(*) OVER()) и сортировка из whitelist.
 */
export async function searchProductsPostgres(
  query: string,
  options?: PostgresSearchOptions
): Promise<SearchResult> {
  const started = Date.now();
  const q = (query || "").trim();
  const limit = Math.min(Math.max(options?.limit ?? 24, 1), 100);
  const offset = Math.max(options?.offset ?? 0, 0);

  // Некорректный confectionerId (не UUID) — честный пустой результат, а не 500.
  if (options?.confectionerId && !UUID_RE.test(options.confectionerId)) {
    return { hits: [], totalHits: 0, processingTimeMs: Date.now() - started, query: q };
  }

  // Сортировка: пользовательская из whitelist, иначе релевантность/витринный порядок.
  const orderBy = options?.sort
    ? ORDER_BY[options.sort]
    : q
      ? "exact_rank ASC, rank DESC, is_featured DESC, created_at DESC"
      : "is_featured DESC, created_at DESC";

  const sql = `
    WITH base AS (
      SELECT
        p.id, p.title, p.description, p.price, p.old_price, p.images,
        p.confectioner_id, p.rating_average, p.reviews_count,
        p.is_featured, p.sales_count, p.tags, p.weight_grams, p.servings,
        p.created_at,
        COALESCE(pc.slug, '') AS category,
        COALESCE(cf."businessName", '') AS confectioner_name,
        COALESCE(cf."city", '') AS city,
        CASE WHEN char_length($1) >= 3 AND p.title % $1 THEN 0 ELSE 1 END AS exact_rank,
        ts_rank(p.search_vector, websearch_to_tsquery('russian', $1)) AS rank
      FROM public.products p
      LEFT JOIN public.confectioners cf ON cf."userId" = p.confectioner_id::text  -- ключ кондитера: userId (legacy-колонка id содержит короткие сид-коды c0/c1)
      LEFT JOIN public.product_categories pc ON pc.id = p.category_id
      WHERE
        p.status = 'published'
        AND p.deleted_at IS NULL
        AND (
          $1 = ''
          OR p.search_vector @@ websearch_to_tsquery('russian', $1)
          OR (char_length($1) >= 3 AND p.title % $1)
          OR p.title ILIKE '%' || $1 || '%'
        )
        AND ($2::uuid IS NULL OR p.confectioner_id = $2::uuid)
        AND ($3::text IS NULL OR pc.slug = $3)
        AND ($4::text IS NULL OR cf."city" = $4)
        AND ($5::int IS NULL OR p.price >= $5)
        AND ($6::int IS NULL OR p.price <= $6)
        AND ($7::float8 IS NULL OR p.rating_average >= $7)
        AND ($8::boolean IS NULL OR p.is_featured = $8)
        AND ($9::boolean IS NULL OR p.created_at >= now() - interval '${NEW_PRODUCT_WINDOW_DAYS} days')
        AND ($10::boolean IS NULL OR COALESCE(p.sales_count, 0) > 0)
    )
    SELECT *, COUNT(*) OVER() AS total_count
    FROM base
    ORDER BY ${orderBy}
    LIMIT $11 OFFSET $12`;

  const params = [
    q,
    options?.confectionerId ?? null,
    options?.category ?? null,
    options?.city ?? null,
    options?.minPrice ?? null,
    options?.maxPrice ?? null,
    options?.minRating ?? null,
    options?.isPopular ?? null,
    options?.isNew ?? null,
    options?.isHit ?? null,
    limit,
    offset,
  ];

  const pool = getPool();
  const { rows, } = await pool.query<Record<string, unknown>>(sql, params);

  const nowMs = Date.now();
  const newWindowMs = NEW_PRODUCT_WINDOW_DAYS * 24 * 60 * 60 * 1000;

  const hits: ProductSearchDocument[] = rows.map((r) => {
    const createdAt = new Date(r.created_at as string);
    return {
      id: r.id as string,
      title: r.title as string,
      description: (r.description as string | null) ?? "",
      category: (r.category as string) ?? "",
      price: Number(r.price) || 0,
      oldPrice: r.old_price != null ? Number(r.old_price) : undefined,
      images: (r.images as string[] | null) ?? [],
      confectionerId: (r.confectioner_id as string) ?? "",
      confectionerName: (r.confectioner_name as string) ?? "",
      city: (r.city as string) ?? "",
      rating: Number(r.rating_average) || 0,
      reviewsCount: Number(r.reviews_count) || 0,
      isPopular: !!r.is_featured,
      isNew: nowMs - createdAt.getTime() < newWindowMs,
      isHit: (Number(r.sales_count) || 0) > 0,
      tags: (r.tags as string[] | null) ?? [],
      weight: r.weight_grams != null ? String(r.weight_grams) : undefined,
      servings: r.servings != null ? Number(r.servings) : undefined,
      createdAt: createdAt.toISOString(),
    };
  });

  return {
    hits,
    totalHits: Number(rows[0]?.total_count ?? 0),
    processingTimeMs: Date.now() - started,
    query: q,
  };
}

/** Доступность Postgres-движка (для /api/search/health). */
export async function isPostgresSearchHealthy(): Promise<boolean> {
  try {
    const pool = getPool();
    const { rowCount } = await pool.query("SELECT 1");
    return (rowCount ?? 0) > 0;
  } catch {
    return false;
  }
}
