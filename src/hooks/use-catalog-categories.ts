"use client";

/**
 * use-catalog-categories.ts — категории каталога из БД с реальными счётчиками.
 *
 * Контракт (зеркало use-published-nav-menu.ts): никогда не бросает; ошибка/
 * пусто → статический fallback (CATEGORIES из mock-data, count = -1 —
 * «счётчик неизвестен, не рендерить бейдж и не скрывать пункт»).
 * 60s in-memory кэш + дедупликация in-flight запроса.
 *
 * Устраняет расхождение «выпадающее меню каталога vs фактический каталог»
 * (указание владельца 2026-12-05): меню шапки/главная/каталог теперь читают
 * те же данные, что и витрина (product_categories + published-счётчики).
 */

import { useEffect, useState } from "react";
import { CATEGORIES } from "@/lib/mock-data";

export interface CatalogCategory {
  slug: string;
  name: string;
  icon: string;
  group: string;
  /** SPA-view для навигационных категорий (Сопутствующие товары), иначе null. */
  link: string | null;
  /**
   * Число published-товаров категории.
   * -1 — «неизвестно» (fallback на статический список: БД недоступна/загрузка).
   */
  count: number;
}

export interface CatalogCategoriesState {
  categories: CatalogCategory[];
  /** true — данные из БД (счётчики реальные); false — статический fallback. */
  isReal: boolean;
}

const CACHE_TTL_MS = 60_000;

let cache: { state: CatalogCategoriesState; expiresAt: number } | null = null;
let inFlight: Promise<CatalogCategoriesState> | null = null;

/** Статический fallback: список из mock-data без фейковых счётчиков. */
const FALLBACK: CatalogCategory[] = CATEGORIES.map((c) => ({
  slug: c.slug,
  name: c.name,
  icon: c.icon,
  group: c.group,
  link: null,
  count: -1,
}));

const FALLBACK_STATE: CatalogCategoriesState = { categories: FALLBACK, isReal: false };

async function fetchCategories(): Promise<CatalogCategoriesState> {
  if (cache && cache.expiresAt > Date.now()) return cache.state;
  if (inFlight) return inFlight;

  const task = (async () => {
    let state = FALLBACK_STATE;
    try {
      const res = await fetch("/api/catalog/categories", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as {
          categories?: Array<{
            slug?: unknown;
            name?: unknown;
            icon?: unknown;
            group?: unknown;
            link?: unknown;
            count?: unknown;
          }>;
        };
        const list = Array.isArray(json.categories) ? json.categories : [];
        const parsed: CatalogCategory[] = [];
        for (const raw of list) {
          if (typeof raw?.slug !== "string" || typeof raw?.name !== "string") continue;
          parsed.push({
            slug: raw.slug,
            name: raw.name,
            icon: typeof raw.icon === "string" && raw.icon ? raw.icon : "🍰",
            group: typeof raw.group === "string" && raw.group ? raw.group : "Кондитерские изделия",
            link: typeof raw.link === "string" && raw.link ? raw.link : null,
            count: typeof raw.count === "number" && Number.isFinite(raw.count) ? raw.count : 0,
          });
        }
        if (parsed.length > 0) {
          state = { categories: parsed, isReal: true };
          cache = { state, expiresAt: Date.now() + CACHE_TTL_MS };
        }
      }
    } catch {
      // никогда не бросаем — остаёмся в fallback
    }
    return state;
  })();

  inFlight = task;
  try {
    return await task;
  } finally {
    inFlight = null;
  }
}

/** Хук категорий каталога (клиентский). Стабильные ссылки-объекты между рендерами. */
export function useCatalogCategories(): CatalogCategoriesState {
  const [state, setState] = useState<CatalogCategoriesState>(FALLBACK_STATE);

  useEffect(() => {
    let alive = true;
    fetchCategories().then((next) => {
      if (alive && next !== FALLBACK_STATE) setState(next);
    });
    return () => {
      alive = false;
    };
  }, []);

  return state;
}

/**
 * Категории «Кондитерские изделия», доступные для показа в меню:
 * при реальных данных скрываем пустые (count === 0) — пункты, ведущие
 * в пустой каталог, являются «мёртвыми ссылками». В fallback (count = -1)
 * показываем весь статический список, как раньше.
 */
export function visibleConfectioneryCategories(categories: CatalogCategory[]): CatalogCategory[] {
  return categories.filter(
    (c) => c.group === "Кондитерские изделия" && (c.count === -1 || c.count > 0)
  );
}
