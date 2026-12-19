import { RouteFallback } from '@/components/route-fallback';
import { pageMetadata } from '@/lib/seo-pages';

// SEO-аудит 2026-12-16 (#2/#3/#7): уникальные метаданные в SSR-HTML.
export const metadata = pageMetadata("corporate-events");

export default function Page() { return <RouteFallback view="corporate-events" />; }
