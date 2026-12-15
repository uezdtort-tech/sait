// GET /api/search/health — статус поисковых движков (Meilisearch + Postgres fallback).
// Используется в Docker healthcheck и админ-панели.
//
// Семантика с каскадом:
//   meili ok                                  → status=ok (200)
//   meili down/unconfigured, postgres ok      → status=degraded (200) — поиск
//                                               работает на Postgres-фоллбэке
//   оба недоступны                            → status=unavailable (503)
import { NextResponse } from "next/server";
import { isMeilisearchHealthy, isMeilisearchConfigured } from "@/lib/meilisearch";
import { isPostgresSearchHealthy } from "@/lib/search-fallback";

export async function GET() {
  const meiliConfigured = isMeilisearchConfigured();
  const [meili, postgres] = await Promise.all([
    isMeilisearchHealthy(),
    isPostgresSearchHealthy(),
  ]);

  const meiliState = meiliConfigured ? (meili ? "ok" : "unavailable") : "not-configured";
  const postgresState = postgres ? "ok" : "unavailable";

  const status = meili ? "ok" : postgres ? "degraded" : "unavailable";
  const httpStatus = meili || postgres ? 200 : 503;

  return NextResponse.json(
    {
      status,
      service: "search",
      engines: { meilisearch: meiliState, postgres: postgresState },
      timestamp: new Date().toISOString(),
    },
    { status: httpStatus }
  );
}
