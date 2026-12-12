/**
 * /storage/v1/[...path] — Storage-маршрут с прозрачным upstream-прокси.
 *
 * РЕЖИМ 1 (прод, STORAGE_UPSTREAM_URL задан): прозрачный прокси в реальный
 * supabase-storage (docker-compose.supabase.yml, сервис supabase-storage,
 * порт 5000). Локальный шим ниже НЕ применяется — весь трафик /storage/v1
 * уходит в реальный контейнер как есть (метод, авторизационные заголовки,
 * Range, тело). Так браузер может продолжать ходить по same-origin
 * /storage/v1/* (см. src/lib/supabase/url.ts), а данные живут в реальном
 * Supabase Storage.
 *
 * РЕЖИМ 2 (локально, STORAGE_UPSTREAM_URL не задан): минимальный шим
 * (локальное файловое хранилище).
 *
 * Покрывает фактическое использование supabase-js storage в проекте:
 *   • upload(path, file, {contentType})      → PUT/POST /storage/v1/object/{bucket}/{path}
 *     (supabase-js шлёт тело как multipart/form-data с File внутри — шим
 *     разбирает форму и сохраняет ТОЛЬКО байты файла, а не всю обёртку)
 *   • getPublicUrl(path)                     → GET /storage/v1/object/public/{bucket}/{path}
 *   • remove(paths)                          → DELETE /storage/v1/object/{bucket}/{path}
 * Файлы лежат в <project>/upload/storage/{bucket}/{path}; метаданные — в
 * storage.objects (stub из supabase/compat/0000_supabase_compat.sql).
 */

import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import { getPool } from "@/lib/postgrest/pool";
import { resolveClaims } from "@/lib/postgrest/jwt";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UPLOAD_ROOT = path.join(process.cwd(), "upload", "storage");

/**
 * Прокси в реальный supabase-storage (STORAGE_UPSTREAM_URL).
 * Возвращает ответ upstream «как есть» (status + ключевые заголовки + поток
 * тела). Транспортная ошибка (upstream недоступен/DNS) → 502 с JSON.
 * HTTP-ошибки самого storage (4xx/5xx) пробрасываются без изменений —
 * это легитимные ответы API, а не сбой прокси.
 */
async function proxyToUpstream(
  req: NextRequest,
  upstreamBase: string,
  segments: string[]
): Promise<NextResponse> {
  // segments уже декодированы — кодируем каждый сегмент заново, слэши
  // остаются разделителями пути (в отличие от кодирования всей строки).
  const target = `${upstreamBase.replace(/\/+$/, "")}/storage/v1/${segments
    .map((s) => encodeURIComponent(s))
    .join("/")}`;

  const headers: Record<string, string> = {};
  for (const name of ["authorization", "apikey", "content-type", "range"]) {
    const value = req.headers.get(name);
    if (value) headers[name] = value;
  }

  const method = req.method.toUpperCase();
  const hasBody = method === "POST" || method === "PUT";
  const body = hasBody ? await req.arrayBuffer() : undefined;

  try {
    const upstream = await fetch(target, {
      method,
      headers,
      body,
      redirect: "manual",
    });

    const responseHeaders: Record<string, string> = {};
    for (const name of [
      "content-type",
      "content-length",
      "content-range",
      "accept-ranges",
      "cache-control",
      "etag",
      "last-modified",
      "location",
    ]) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders[name] = value;
    }

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "upstream storage error";
    console.warn("[storage-proxy] upstream failed:", message);
    return NextResponse.json(
      { code: "STORAGE_UPSTREAM_ERROR", message: `Upstream storage недоступен: ${message}` },
      { status: 502 }
    );
  }
}

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
  ".mp3": "audio/mpeg",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
};

type Ctx = { params: Promise<{ path?: string[] }> };

/** Безопасный путь: без '..' и абсолютных сегментов. */
function safeJoin(parts: string[]): string {
  const clean = parts.filter((p) => p && p !== "." && p !== ".." && !p.includes("/") && !p.includes("\\"));
  if (clean.length !== parts.length) throw new Error("unsafe path");
  return path.join(...clean);
}

async function objectRow(bucket: string, objectPath: string, size: number, mime: string): Promise<void> {
  try {
    const pool = getPool();
    await pool.query(
      `INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ($1, $2, $3::jsonb)`,
      [bucket, objectPath, JSON.stringify({ size, mimetype: mime })]
    );
  } catch {
    // метаданные некритичны — не валим upload
  }
}

async function handle(req: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const { path: rawPath } = await ctx.params;
  const segments = (rawPath ?? []).map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });

  // РЕЖИМ 1: STORAGE_UPSTREAM_URL задан → прозрачный прокси в реальный
  // supabase-storage (единственное место решения о режиме — здесь).
  const upstream = (process.env.STORAGE_UPSTREAM_URL || "").trim();
  if (upstream) {
    return proxyToUpstream(req, upstream, segments);
  }

  // РЕЖИМ 2: локальный шим (без STORAGE_UPSTREAM_URL поведение не меняется).
  try {
    // /storage/v1/object/public/{bucket}/{path...} | /storage/v1/object/{bucket}/{path...}
    if (segments[0]?.toLowerCase() !== "object") {
      return NextResponse.json({ code: "NOT_IMPLEMENTED", message: `Unsupported storage path: /${segments.join("/")}` }, { status: 501 });
    }
    const rest = segments.slice(1);
    const isPublicRead = rest[0]?.toLowerCase() === "public";
    const bucketAndPath = isPublicRead ? rest.slice(1) : rest;
    if (bucketAndPath.length < 2) {
      return NextResponse.json({ code: "BAD_PATH", message: "Expected /object/{bucket}/{path}" }, { status: 400 });
    }
    const bucket = bucketAndPath[0];
    const objectParts = bucketAndPath.slice(1);
    let objectPath: string;
    let absPath: string;
    try {
      objectPath = objectParts.join("/");
      absPath = path.join(UPLOAD_ROOT, safeJoin([bucket, ...objectParts]));
    } catch {
      return NextResponse.json({ code: "BAD_PATH", message: "Unsafe object path" }, { status: 400 });
    }

    if (req.method === "GET" || req.method === "HEAD") {
      if (!isPublicRead) {
        const claims = await resolveClaims(req);
        if (claims.role === "anon") {
          return NextResponse.json({ code: "UNAUTHORIZED", message: "Auth required for non-public objects" }, { status: 401 });
        }
      }
      const data = await fs.readFile(absPath);
      const ext = path.extname(absPath).toLowerCase();
      const mime = MIME[ext] || "application/octet-stream";
      return new NextResponse(isPublicRead || req.method === "GET" ? new Uint8Array(data) : null, {
        status: 200,
        headers: { "Content-Type": mime, "Content-Length": String(data.length), "Cache-Control": "public, max-age=3600" },
      });
    }

    if (req.method === "POST" || req.method === "PUT") {
      const claims = await resolveClaims(req);
      if (claims.role === "anon") {
        return NextResponse.json({ code: "UNAUTHORIZED", message: "Auth required to upload" }, { status: 401 });
      }
      const ext = path.extname(absPath).toLowerCase();
      const headerType = req.headers.get("content-type")?.split(";")[0] || "";

      // supabase-js storage.upload отправляет FormData с File внутри.
      // Исторический баг: тело multipart сохранялось ЦЕЛИКОМ (с boundary и
      // заголовками), файл на диске оказывался битым. Разбираем форму и берём
      // только байты файла; mime берём из file.type, затем из заголовка, затем
      // по расширению.
      let buf: Buffer;
      let mime = "";
      const isMultipart = headerType === "multipart/form-data";
      if (isMultipart) {
        const form = await req.formData();
        const fileEntry = Array.from(form.values()).find((v): v is File => v instanceof File);
        if (fileEntry) {
          buf = Buffer.from(await fileEntry.arrayBuffer());
          mime = fileEntry.type || "";
        } else {
          // multipart без файла — нечего сохранять
          return NextResponse.json({ code: "BAD_UPLOAD", message: "Multipart body without a file part" }, { status: 400 });
        }
      } else {
        buf = Buffer.from(await req.arrayBuffer());
        mime = headerType;
      }
      if (!mime) mime = MIME[ext] || "application/octet-stream";

      await fs.mkdir(path.dirname(absPath), { recursive: true });
      await fs.writeFile(absPath, buf);
      await objectRow(bucket, objectPath, buf.length, mime);
      return NextResponse.json({ Key: `${bucket}/${objectPath}`, Id: `${bucket}/${objectPath}`, path: objectPath, fullPath: `${bucket}/${objectPath}` }, { status: 200 });
    }

    if (req.method === "DELETE") {
      const claims = await resolveClaims(req);
      if (claims.role === "anon") {
        return NextResponse.json({ code: "UNAUTHORIZED", message: "Auth required to delete" }, { status: 401 });
      }
      try {
        await fs.unlink(absPath);
      } catch {
        /* уже нет — ок для идемпотентности */
      }
      return NextResponse.json([{ name: objectPath }], { status: 200 });
    }

    return NextResponse.json({ code: "METHOD_NOT_ALLOWED", message: `Method ${req.method} not supported` }, { status: 405 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "storage error";
    const status = message.includes("unsafe path") ? 400 : 500;
    return NextResponse.json({ code: "STORAGE_ERROR", message }, { status });
  }
}

export const GET = handle;
export const HEAD = handle;
export const POST = handle;
export const PUT = handle;
export const DELETE = handle;
