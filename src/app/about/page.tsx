import { RouteFallback } from '@/components/route-fallback';
import { pageMetadata } from '@/lib/seo-pages';

// SEO-аудит 2026-12-16 (#2/#3/#7): уникальные title/description + hreflang.
export const metadata = pageMetadata("about");

// Next.js 15+: searchParams является Promise, нужно await
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ legal?: string }>;
}) {
  const params = await searchParams;
  const legal = params.legal ? { legal: params.legal } : undefined;
  return <RouteFallback view="about" params={legal} />;
}
