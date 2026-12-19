import { RouteFallback } from '@/components/route-fallback';
import { pageMetadata } from '@/lib/seo-pages';
import { JsonLd, breadcrumbJsonLd } from '@/lib/schema-org';

// SEO-аудит 2026-12-16 (#4/#7/#8): уникальные метаданные + BreadcrumbList.
export const metadata = pageMetadata("cake-builder");

export default function Page() {
  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Главная", url: "/" },
          { name: "Конструктор тортов", url: "/cake-builder" },
        ])}
      />
      <RouteFallback view="cake-builder" />
    </>
  );
}
