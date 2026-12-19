/**
 * /product?id={uuid|slug} — карточка товара (deep link).
 *
 * Раньше URL-маршрута /product не существовало: переход по прямой ссылке
 * отдавал 404 («Страница не найдена»), хотя view 'product' поддерживался
 * SPA-навигацией. Теперь карточка открывается по ссылке и шарится.
 *
 * SEO-аудит conditera.ru 2026-12-19 (#6): раньше страница отдавала
 * только статические метаданные (canonical → /catalog), а Product/Offer
 * JSON-LD не попадал в SSR-HTML — поисковый робот не видел разметку
 * товара (productJsonLd существовал, но нигде не использовался).
 *
 * Теперь: серверный компонент читает ?id=, дотягивает товар из БД
 * (service_role, только published) и кладёт Product JSON-LD в HTML ДО
 * гидрации. Ошибка БД / пустой результат → JSON-LD просто не рендерится,
 * страница работает как раньше (SPA fallback). Динамические SPA-данные
 * по-прежнему грузит клиентский RouteFallback.
 *
 * Параметры читает RouteFallback (URLSearchParams → store.nav.params.id).
 */
import { RouteFallback } from "@/components/route-fallback";
import { pageMetadata } from "@/lib/seo-pages";
import { JsonLd, productJsonLd } from "@/lib/schema-org";
import { supabaseAdmin } from "@/lib/supabase/admin";

// SEO-аудит 2026-12-16 (#2/#3/#7): единые метаданные из seo-pages
// (canonical → /catalog, query-URL ?id=… — класс дублей).
export const metadata = pageMetadata("product");

interface ProductPageProps {
  // Next.js 16 App Router: searchParams — Promise.
  searchParams: Promise<{ id?: string | string[] }>;
}

/** Форма товара для JSON-LD (минимальный набор полей, без join'ов). */
interface ProductSchemaRow {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  price: number;
  rating_average: number;
  reviews_count: number;
  images: { url: string; is_primary: boolean; sort_order: number }[];
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Тихая загрузка товара для разметки. Никогда не бросает: при недоступной
 * БД / отсутствующем товаре страница должна рендериться как раньше.
 * only published + not deleted — как useProduct() на клиенте.
 */
async function fetchProductForSchema(rawId: string): Promise<ProductSchemaRow | null> {
  try {
    const id = rawId.trim().slice(0, 200);
    if (!id) return null;
    let query = supabaseAdmin
      .from("products")
      .select(
        `id, slug, title, description, price, rating_average, reviews_count,
         images:product_images(url, is_primary, sort_order)`
      )
      .eq("status", "published")
      .is("deleted_at", null)
      .limit(1);
    // id может быть UUID (deep link из CRM/Telegram) или slug (шаринг из UI).
    query = UUID_RE.test(id) ? query.eq("id", id) : query.eq("slug", id);
    const { data, error } = await query;
    if (error || !data || data.length === 0) return null;
    return data[0] as ProductSchemaRow;
  } catch {
    return null;
  }
}

/** Главное фото (is_primary, затем sort_order); запасной вариант — /logo.png. */
function primaryImage(images: ProductSchemaRow["images"] | undefined): string {
  if (!images || images.length === 0) return "/logo.png";
  const sorted = [...images].sort((a, b) => {
    if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
    return (a.sort_order ?? 0) - (b.sort_order ?? 0);
  });
  return sorted[0]?.url || "/logo.png";
}

export default async function ProductDeepLinkPage({ searchParams }: ProductPageProps) {
  const params = await searchParams;
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  const product = rawId ? await fetchProductForSchema(rawId) : null;

  return (
    <>
      {product && (
        <JsonLd
          data={productJsonLd({
            id: product.id,
            title: product.title,
            description: product.description || product.title,
            price: product.price,
            image: primaryImage(product.images),
            category: undefined,
            availability: "inStock",
            // Честные рейтинги: пустые значения не размечаем (Google
            // штрафует за выдуманные AggregateRating).
            ...(product.rating_average > 0 && product.reviews_count > 0
              ? { rating: product.rating_average, reviewCount: product.reviews_count }
              : {}),
          })}
        />
      )}
      <RouteFallback view="product" />
    </>
  );
}
