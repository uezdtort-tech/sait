/**
 * Центральный источник абсолютного базового URL приложения.
 *
 * Аудит conditera.ru (2026-11-28): schema.org JSON-LD, sitemap, robots, og:url
 * и платёжные callback-URL уходили на http://localhost:3000, потому что
 * `NEXT_PUBLIC_APP_URL || "http://localhost:3000"` использовался точечно,
 * а в прод-контейнере переменная не задана — побеждал localhost-фолбэк.
 *
 * Теперь направление фолбэка обратное: без явной переменной
 *   - production-сборка/рантайм  → https://conditera.ru
 *   - dev/песочница              → http://localhost:3000
 * Явно заданная NEXT_PUBLIC_APP_URL по-прежнему побеждает всё.
 *
 * Значения NEXT_PUBLIC_* инлайнятся в клиентский бандл на этапе сборки,
 * поэтому этот модуль безопасен и на сервере, и в клиентских компонентах.
 */
const ENV_URL = process.env.NEXT_PUBLIC_APP_URL?.trim();

const FALLBACK_URL =
  process.env.NODE_ENV === "production"
    ? "https://conditera.ru"
    : "http://localhost:3000";

export const APP_URL: string = (
  ENV_URL && ENV_URL.length > 0 ? ENV_URL : FALLBACK_URL
).replace(/\/+$/, "");
