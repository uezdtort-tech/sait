/**
 * GET /api/telegram/webapp
 *
 * Возвращает данные для Telegram Mini App:
 *   - Каталог тортов (топ-20)
 *   - Кондитеры (топ-10)
 *   - Акции
 *   - Информация о пользователе (из Telegram WebApp initData)
 *
 * Query: ?initData=... (Telegram WebApp initData string)
 *
 * Безопасность:
 *   • Telegram user из initData проверяется подписью HMAC-SHA256
 *     (validateTelegramInitData, src/lib/telegram-webapp.ts — алгоритм
 *     Telegram Bot API). Production: fail-closed — без TELEGRAM_BOT_TOKEN
 *     или при невалидной подписи/истёкшей auth_date user=null (гость).
 *     Dev без токена: мягкий разбор с warn (локальный Mini App без бота).
 *   • При сбое БД — возвращаем пустые массивы (не блокируем Mini App).
 *   • Type-safe interfaces для всех возвращаемых данных.
 */
import { NextRequest, NextResponse } from "next/server";
import { APP_URL } from "@/lib/app-url";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { handleRouteError } from "@/lib/http-helpers";
import {
  parseInitDataUnsafeDev,
  validateTelegramInitData,
} from "@/lib/telegram-webapp";

export const runtime = "nodejs";

interface SupabaseError {
  message: string;
}

interface TgUser {
  id?: number;
  first_name?: string;
  username?: string;
  photo_url?: string;
}

interface ProductRow {
  id: string;
  title: string;
  price: number;
  old_price: number | null;
  images: string[] | null;
  rating_average: number | null;
  reviews_count: number | null;
  servings: number | null;
  categoryId: string | null; // локальный pgrst-шим: snake_case колонка products.category_id
}

interface ConfectionerRow {
  id: string;
  businessName: string;
  avatar: string | null;
  city: string | null;
  rating: number | null;
  reviewsCount: number | null;
  specialization: string[] | null;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const sp = request.nextUrl.searchParams;
    const initData = sp.get("initData") || "";

    // Валидация initData: подпись HMAC-SHA256 по алгоритму Telegram.
    // Production — fail-closed; dev без токена — мягкий разбор (warn).
    const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || "";
    let tgUser: TgUser | null = null;
    if (initData) {
      if (botToken) {
        const validated = validateTelegramInitData(initData, botToken);
        if (validated.ok) {
          tgUser = validated.user;
        } else {
          // Спуфинг/старые данные — пользователь считается гостем, ответ не ломаем
          console.warn(`[telegram/webapp] initData rejected: ${validated.reason}`);
        }
      } else if (process.env.NODE_ENV !== "production") {
        tgUser = parseInitDataUnsafeDev(initData);
        if (tgUser) {
          console.warn(
            "[telegram/webapp] TELEGRAM_BOT_TOKEN не задан — initData принят БЕЗ проверки подписи (только dev)"
          );
        }
      } else {
        console.warn(
          "[telegram/webapp] TELEGRAM_BOT_TOKEN отсутствует в production — initData отклонён (fail-closed)"
        );
      }
    }

    // Загружаем каталог товаров (топ-20 по рейтингу)
    let products: ProductRow[] = [];
    try {
      const { data, error } = await supabaseAdmin
        .from("products")
        .select("id, title, price, old_price, images, rating_average, reviews_count, servings, category_id")
        .eq("status", "published")
        .order("rating_average", { ascending: false })
        .limit(20) as { data: ProductRow[] | null; error: SupabaseError | null };

      if (error) {
        console.warn("[telegram/webapp] products query failed:", error.message);
      }
      products = data || [];
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.warn("[telegram/webapp] products load failed:", msg);
    }

    // Загружаем кондитеров (топ-10 по рейтингу)
    let confectioners: ConfectionerRow[] = [];
    try {
      const { data, error } = await supabaseAdmin
        .from("confectioners")
        .select("id, businessName, avatar, city, rating, reviewsCount, specialization")
        .eq("verified", true)
        .order("rating", { ascending: false })
        .limit(10) as { data: ConfectionerRow[] | null; error: SupabaseError | null };

      if (error) {
        console.warn("[telegram/webapp] confectioners query failed:", error.message);
      }
      confectioners = data || [];
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.warn("[telegram/webapp] confectioners load failed:", msg);
    }

    return NextResponse.json({
      user: tgUser
        ? {
            id: tgUser.id,
            name: tgUser.first_name || tgUser.username || "Пользователь",
            avatar: tgUser.photo_url,
          }
        : null,
      products,
      confectioners,
      promotions: [],
      app: {
        name: "Кондитера",
        description: "Уездный кондитер — от торта до сладкого стола",
        url: APP_URL,
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
