/**
 * GET /api/cron/sitemap-refresh — принудительная ревалидация и прогрев sitemap.xml.
 *
 * Sitemap уже ISR (revalidate=60), но cron гарантирует:
 *   1. revalidatePath("/sitemap.xml") — мгновенная перегенерация,
 *      не дожидаясь окна ISR (полезно после массовых публикаций).
 *   2. Прогрев: собственный GET sitemap.xml, чтобы кэш был тёплым
 *      для поисковых ботов.
 *   3. Запись прогона в журнал cron-runs (история в админке; прямой
 *      вызов модуля вместо HTTP self-call — Gate 20 G9.8).
 *
 * Auth: X-Cron-Secret header (см. src/lib/cron-auth.ts).
 */
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { verifyCronSecret, cronUnauthorized } from "@/lib/cron-auth";
import { recordCronRun } from "@/lib/cron-runs";
import { resolveAppBaseUrl } from "@/lib/app-url";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (!verifyCronSecret(req)) return cronUnauthorized();

  const startedAt = Date.now();
  try {
    revalidatePath("/sitemap.xml");

    // Прогрев кэша: запрос собственной sitemap сразу после ревалидации.
    // База — origin входящего запроса (Gate 20 G9.7: без NEXT_PUBLIC_APP_URL
    // и без хардкода localhost:3000).
    let urlCount = -1;
    const warmBase = resolveAppBaseUrl(req);
    if (warmBase) {
      try {
        const res = await fetch(`${warmBase}/sitemap.xml`, { cache: "no-store" });
        if (res.ok) {
          const xml = await res.text();
          urlCount = (xml.match(/<url>/g) || []).length;
        }
      } catch {
        // прогрев не критичен
      }
    }

    const duration = Date.now() - startedAt;
    console.info(`[cron:sitemap-refresh] revalidated, urls=${urlCount}, ${duration}ms`);

    // История прогонов — ПРЯМОЙ вызов модуля cron-runs вместо HTTP
    // self-call (Gate 20 G9.8)
    try {
      await recordCronRun({
        workflow: "sitemap-refresh",
        status: "success",
        duration,
        sent: urlCount < 0 ? undefined : urlCount,
      });
    } catch {
      // статус не критичен
    }

    return NextResponse.json({ success: true, urls: urlCount, durationMs: duration });
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error("[cron:sitemap-refresh] failed:", detail);
    return NextResponse.json({ success: false, error: detail }, { status: 500 });
  }
}
