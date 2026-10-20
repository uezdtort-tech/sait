/**
 * app-url.ts — серверный базовый URL приложения для АБСОЛЮТНЫХ ссылок,
 * уходящих наружу (returnUrl платёжного провайдера, OAuth-redirect,
 * прогрев собственного sitemap cron'ом).
 *
 * Приоритет:
 *   1. NEXT_PUBLIC_APP_URL (канон при заданном кастомном домене);
 *   2. APP_URL (server-only алиас, тот же приоритет, что в src/lib/email.ts);
 *   3. Origin входящего запроса (x-forwarded-host/proto или req.url) —
 *      env-независимый дефолт, корректный и на превью, и в проде.
 *
 * Gate 20 G9.7: прежде дефолты расходились по файлам —
 * `http://localhost:3000` (checkout returnUrl, payment/create, oauth callback,
 * telegram webapp) против `https://conditera.ru` (telegram-примеры) — и при
 * незаданном env в прод-путь подставлялся абсолютный localhost. Теперь
 * хардкод localhost запрещён: явный localhost в env в production
 * игнорируется (warn), fallback — origin запроса.
 *
 * Вызов без request (нужны только относительные ссылки) → "" — вызывающий
 * код конкатенирует путь: `` + "/checkout/success" = "/checkout/success".
 */

export function originFromRequest(req: Request): string {
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (host) {
    const forwardedProto = req.headers.get("x-forwarded-proto");
    const proto =
      forwardedProto ||
      (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
    return `${proto}://${host}`;
  }
  try {
    return new URL(req.url).origin;
  } catch {
    return "";
  }
}

export function resolveAppBaseUrl(req?: Request): string {
  const fromEnv = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    ""
  ).trim();

  if (fromEnv) {
    try {
      const u = new URL(fromEnv);
      const isLocal =
        u.hostname === "localhost" ||
        u.hostname === "127.0.0.1" ||
        u.hostname === "0.0.0.0";
      if (!(process.env.NODE_ENV === "production" && isLocal)) {
        return fromEnv.replace(/\/+$/, "");
      }
      console.warn(
        "[app-url] localhost в NEXT_PUBLIC_APP_URL/APP_URL игнорируется в production — использую origin запроса"
      );
    } catch {
      console.warn(
        "[app-url] невалидный NEXT_PUBLIC_APP_URL/APP_URL — использую origin запроса"
      );
    }
  }

  if (req) return originFromRequest(req);
  return "";
}
