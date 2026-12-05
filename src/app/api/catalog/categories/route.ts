/**
 * GET /api/catalog/categories — активные категории каталога с РЕАЛЬНЫМИ
 * счётчиками товаров (public).
 *
 * Источник истины — таблица product_categories (миграция 0002: 28 категорий
 * из ТЗ: slug, name, icon, group_name, link, sort_order, is_active).
 * Счётчики считаются по products (status = 'published') через category_id —
 * это устраняет расхождение «выпадающее меню каталога vs фактический
 * каталог» (указание владельца 2026-12-05: в меню 8 тортов, в каталоге 2 —
 * статические mock-значения CATEGORIES[].count больше не используются
 * в шапке/главной/каталоге).
 *
 * Контракт ответа:
 * {
 *   categories: [{ slug, name, icon, group, link, count }],
 *   total: number,          // всего published-товаров
 *   ts: string              // ISO-время формирования
 * }
 *
 * Категории группы «Сопутствующие товары» имеют link (SPA-view: decor-shop,
 * supplier-shop, services-shop, gift-certificates) — это навигационные
 * страницы, а не списки товаров, count для них не значим.
 *
 * Кэш: in-memory 60 c (проектная политика — локальный кэш без middleware);
 * при ошибке БД → 503 с пустым списком (клиентские хуки уходят в fallback
 * на статический список без счётчиков, приложение остаётся рабочим).
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const CACHE_TTL_MS = 60_000;

interface CategoryRow {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
  group_name: string | null;
  link: string | null;
  sort_order: number | null;
}

type CacheEntry = { payload: unknown; expiresAt: number };

// Модульный кэш (переживает HMR-обновления компонент, сбрасывается рестартом).
const globalCache = globalThis as typeof globalThis & {
  __catalogCategoriesCache?: CacheEntry;
  __catalogCategoriesInFlight?: Promise<unknown>;
};

async function loadCategories(): Promise<unknown> {
  const cached = globalCache.__catalogCategoriesCache;
  if (cached && cached.expiresAt > Date.now()) return cached.payload;

  const inflight = globalCache.__catalogCategoriesInFlight;
  if (inflight) return inflight;

  const task = (async () => {
    const [catsRes, prodsRes] = await Promise.all([
      supabaseAdmin
        .from("product_categories")
        .select("id,slug,name,icon,group_name,link,sort_order")
        .eq("is_active", true),
      supabaseAdmin.from("products").select("category_id,status").eq("status", "published"),
    ]);

    if (catsRes.error) throw catsRes.error;
    if (prodsRes.error) throw prodsRes.error;

    const rows = (catsRes.data ?? []) as unknown as CategoryRow[];
    const products = (prodsRes.data ?? []) as unknown as {
      category_id: string | null;
      status: string | null;
    }[];

    const idToSlug = new Map<string, string>();
    for (const row of rows) idToSlug.set(row.id, row.slug);

    const counts = new Map<string, number>();
    for (const p of products) {
      if (!p.category_id) continue;
      const slug = idToSlug.get(p.category_id);
      if (!slug) continue;
      counts.set(slug, (counts.get(slug) ?? 0) + 1);
    }

    const categories = rows
      .slice()
      .sort((a, b) => {
        const ao = a.sort_order ?? Number.MAX_SAFE_INTEGER;
        const bo = b.sort_order ?? Number.MAX_SAFE_INTEGER;
        if (ao !== bo) return ao - bo;
        return a.slug.localeCompare(b.slug);
      })
      .map((c) => ({
        slug: c.slug,
        name: c.name,
        icon: c.icon ?? "🍰",
        group: c.group_name ?? "Кондитерские изделия",
        link: c.link ?? null,
        count: counts.get(c.slug) ?? 0,
      }));

    const payload = {
      categories,
      total: products.length,
      ts: new Date().toISOString(),
    };

    globalCache.__catalogCategoriesCache = { payload, expiresAt: Date.now() + CACHE_TTL_MS };
    return payload;
  })();

  globalCache.__catalogCategoriesInFlight = task;
  try {
    return await task;
  } finally {
    globalCache.__catalogCategoriesInFlight = undefined;
  }
}

export async function GET() {
  try {
    const payload = await loadCategories();
    return NextResponse.json(payload, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[api/catalog/categories] load failed:", error);
    return NextResponse.json(
      { categories: [], total: 0, error: "catalog_categories_unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
