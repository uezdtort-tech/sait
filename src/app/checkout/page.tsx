import { RouteFallback } from '@/components/route-fallback';
import { pageMetadata } from '@/lib/seo-pages';

// Приватная страница: robots noindex, nofollow (SEO-аудит 2026-12-16).
export const metadata = pageMetadata("checkout");

export default function Page() { return <RouteFallback view="checkout" />; }
