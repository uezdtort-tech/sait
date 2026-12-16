import { RouteFallback } from '@/components/route-fallback';
import { pageMetadata } from '@/lib/seo-pages';
import { JsonLd, breadcrumbJsonLd } from '@/lib/schema-org';

// SEO-аудит 2026-12-16 (#2/#3/#7/#8): уникальные title/description + canonical
// + hreflang в SSR-HTML, BreadcrumbList для расширенного сниппета.
export const metadata = pageMetadata("catalog");

export default function Page() {
  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Главная", url: "/" },
          { name: "Каталог кондитерских изделий", url: "/catalog" },
        ])}
      />
      <RouteFallback view="catalog" />
    </>
  );
}
