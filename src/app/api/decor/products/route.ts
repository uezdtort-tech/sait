/**
 * GET /api/decor/products — товары витрины декора (decor_products, 0040).
 *
 * Public: активные товары (?shopId= фильтр, ?limit= до 200). Ответ:
 *   { products: [...], total }
 *
 * images — jsonb (массив URL-строк). price — рубли (число).
 */
import { NextRequest, NextResponse } from "next/server";
import { Pool } from "pg";

const globalForPool = globalThis as unknown as { __conditeraPgPool?: Pool };

function getPool(): Pool {
  if (globalForPool.__conditeraPgPool) return globalForPool.__conditeraPgPool;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }
  const pool = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  globalForPool.__conditeraPgPool = pool;
  return pool;
}

interface DecorProductRow {
  id: string;
  shop_id: string | null;
  title: string;
  description: string | null;
  price: number | string | null;
  images: unknown;
  category: string | null;
  in_stock: boolean | null;
  is_active: boolean | null;
  created_at: string;
}

function normalizeImages(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((i): i is string => typeof i === "string" && i.length > 0);
  }
  if (typeof raw === "string" && raw.startsWith("[")) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((i): i is string => typeof i === "string" && i.length > 0);
      }
    } catch {
      // повреждённый jsonb — возвращаем пусто
    }
  }
  return [];
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const sp = request.nextUrl.searchParams;
    const shopId = sp.get("shopId");
    const limit = Math.min(Math.max(parseInt(sp.get("limit") || "60", 10) || 60, 1), 200);

    const pool = getPool();
    let queryText = "SELECT * FROM decor_products WHERE is_active = true ORDER BY created_at DESC LIMIT $1";
    const params: any[] = [limit];

    if (shopId) {
      queryText = "SELECT * FROM decor_products WHERE is_active = true AND shop_id = $2 ORDER BY created_at DESC LIMIT $1";
      params.push(shopId);
    }

    const result = await pool.query(queryText, params);
    const rows: DecorProductRow[] = result.rows as unknown as DecorProductRow[];

    const products = rows.map((row) => ({
      id: row.id,
      shopId: row.shop_id,
      title: row.title,
      description: row.description || "",
      price: Number(row.price ?? 0),
      images: normalizeImages(row.images),
      category: row.category || null,
      inStock: row.in_stock !== false,
      createdAt: row.created_at,
    }));

    return NextResponse.json({ products, total: products.length });
  } catch (err) {
    console.error("[decor/products] unexpected:", err);
    return NextResponse.json(
      { error: "Внутренняя ошибка", products: [], total: 0 },
      { status: 500 }
    );
  }
}
