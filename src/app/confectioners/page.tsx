import { RouteFallback } from '@/components/route-fallback';
import { pageMetadata } from '@/lib/seo-pages';
import { JsonLd, breadcrumbJsonLd } from '@/lib/schema-org';

// SEO-аудит 2026-12-16 (#2/#3/#7/#8/#9): уникальные метаданные + BreadcrumbList.
export const metadata = pageMetadata("confectioners");

export default function Page() {
  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Главная", url: "/" },
          { name: "Частные кондитеры", url: "/confectioners" },
        ])}
      />
      <RouteFallback view="confectioners" />
    </>
  );
}
