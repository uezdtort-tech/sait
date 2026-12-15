// GET /api/search?q=торт&category=cakes&maxPrice=3000&sort=price:asc
// Каскадный поиск: Meilisearch (если сконфигурирован) → Postgres FTS+trigram fallback.
//
// Контракт ответа:
//   hits, totalHits, processingTimeMs, limit, offset — как раньше;
//   engine: "meilisearch" | "postgres" — какой движок реально отвечал;
//   degraded: true — Meili был ожидаем (сконфигурирован), но отвёл и запрос
//           обслужен Postgres-фоллбэком; false — штатный путь.
//   503 — только когда недоступны ОБОИ движка (поиск объективно сломан).
//
// Если MEILI_MASTER_KEY не задан — Postgres является первичным движком
// (degraded=false: деградации нет, это штатная конфигурация).
import { NextRequest, NextResponse } from "next/server";
import { searchProducts, isMeilisearchConfigured } from "@/lib/meilisearch";
import { searchProductsPostgres } from "@/lib/search-fallback";
import { z } from "zod";

const searchSchema = z.object({
  q: z.string().max(500).default(""),
  category: z.string().max(50).optional(),
  confectionerId: z.string().max(100).optional(),
  city: z.string().max(100).optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  isPopular: z.coerce.boolean().optional(),
  isNew: z.coerce.boolean().optional(),
  isHit: z.coerce.boolean().optional(),
  sort: z.enum(["price:asc", "price:desc", "rating:desc", "createdAt:desc"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(24),
  offset: z.coerce.number().int().min(0).default(0),
});

function engine503(meiliStage: string, pgError: unknown) {
  console.error("[search] оба движка недоступны:", { meiliStage, pgError });
  return NextResponse.json(
    {
      error: "Search unavailable",
      message: "Оба поисковых движка недоступны. Повторите попытку позже.",
      engines: { meilisearch: meiliStage, postgres: "error" },
    },
    { status: 503 }
  );
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const rawParams: Record<string, string> = {};
    searchParams.forEach((value, key) => {
      rawParams[key] = value;
    });

    const parse = searchSchema.safeParse(rawParams);
    if (!parse.success) {
      return NextResponse.json(
        { error: "Invalid search parameters", details: parse.error.flatten() },
        { status: 400 }
      );
    }

    const params = parse.data;
    const options = {
      category: params.category,
      confectionerId: params.confectionerId,
      city: params.city,
      minPrice: params.minPrice,
      maxPrice: params.maxPrice,
      minRating: params.minRating,
      isPopular: params.isPopular,
      isNew: params.isNew,
      isHit: params.isHit,
      sort: params.sort,
      limit: params.limit,
      offset: params.offset,
    } as const;

    let result;
    let engine: "meilisearch" | "postgres";
    let degraded = false;

    if (isMeilisearchConfigured()) {
      try {
        result = await searchProducts(params.q, options);
        engine = "meilisearch";
      } catch (meiliError) {
        // Meili сконфигурирован, но отвёл — обслуживаем Postgres-фоллбэком.
        console.warn(
          "[search] Meilisearch недоступен → Postgres fallback:",
          (meiliError as Error).message
        );
        try {
          result = await searchProductsPostgres(params.q, options);
          engine = "postgres";
          degraded = true;
        } catch (pgError) {
          return engine503("error", pgError);
        }
      }
    } else {
      // Meili не сконфигурирован — Postgres первичен по умолчанию.
      try {
        result = await searchProductsPostgres(params.q, options);
        engine = "postgres";
      } catch (pgError) {
        return engine503("not-configured", pgError);
      }
    }

    return NextResponse.json({
      query: params.q,
      hits: result.hits,
      totalHits: result.totalHits,
      processingTimeMs: result.processingTimeMs,
      limit: params.limit,
      offset: params.offset,
      engine,
      degraded,
    });
  } catch (error) {
    console.error("GET /api/search error:", error);
    return NextResponse.json(
      { error: "Search failed", message: (error as Error).message },
      { status: 500 }
    );
  }
}
