/**
 * /product?id={uuid|slug} — карточка товара (deep link).
 *
 * Раньше URL-маршрута /product не существовало: переход по прямой ссылке
 * отдавал 404 («Страница не найдена»), хотя view 'product' поддерживался
 * SPA-навигацией. Теперь карточка открывается по ссылке и шарится.
 *
 * Параметры читает RouteFallback (URLSearchParams → store.nav.params.id).
 */
import { RouteFallback } from "@/components/route-fallback";
import { pageMetadata } from "@/lib/seo-pages";

// SEO-аудит 2026-12-16 (#2/#3/#7): единые метаданные из seo-pages
// (canonical → /catalog, query-URL ?id=… — класс дублей).
export const metadata = pageMetadata("product");

export default function Page() {
  return <RouteFallback view="product" />;
}
