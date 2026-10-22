/**
 * Gate 22 (Этап 2b) — регрессионные тесты Storage privacy fix.
 *
 * Контракт приватных бакетов (зарегистрированных в storage.buckets с public=false):
 *   • GET/HEAD через /object/public/{bucket}/... → 404 (объект «не существует»);
 *   • GET/HEAD через /object/{bucket}/... → anon 401, аутентифицированный не-staff 403,
 *     staff (MODERATOR/ADMIN/SUPER_ADMIN/service_role) 200;
 *   • POST/PUT/DELETE приватного бакета — только staff;
 *   • Cache-Control приватных объектов — private, no-store;
 *   • публичные и незарегистрированные бакеты — прежнее поведение (совместимость).
 *
 * Файлы реальные (в gitignored upload/storage) — мокается только PG-пул и роли.
 */

import { beforeEach, afterAll, describe, expect, it, vi } from "vitest";
import { promises as fs } from "fs";
import path from "path";
import type { NextRequest } from "next/server";

const queryMock = vi.fn();
const resolveClaimsMock = vi.fn();
const hasAnyRoleMock = vi.fn();

vi.mock("@/lib/postgrest/pool", () => ({
  getPool: () => ({ query: queryMock }),
}));

vi.mock("@/lib/postgrest/jwt", () => ({
  resolveClaims: (req: unknown) => resolveClaimsMock(req),
}));

vi.mock("@/lib/role-guards", () => ({
  hasAnyRole: (userId: string, roles: readonly string[]) => hasAnyRoleMock(userId, roles),
}));

import { GET, HEAD, POST, DELETE } from "./route";

type Ctx = { params: Promise<{ path?: string[] }> };

const UPLOAD_ROOT = path.join(process.cwd(), "upload", "storage");
const createdPaths: string[] = [];

async function seedFile(bucket: string, rel: string): Promise<void> {
  const abs = path.join(UPLOAD_ROOT, bucket, rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, "file-bytes");
  createdPaths.push(abs);
}

function ctxFor(...segments: string[]): Ctx {
  return { params: Promise.resolve({ path: segments }) };
}

function req(method: string, headers: Record<string, string> = {}, body = ""): NextRequest {
  return new Request(`http://localhost:3000/storage/v1/object/x`, {
    method,
    headers,
    body: method === "GET" || method === "HEAD" || method === "DELETE" ? undefined : body,
  }) as unknown as NextRequest;
}

function bucketsRow(publicFlag: boolean) {
  // SELECT public FROM storage.buckets WHERE id = $1 LIMIT 1
  queryMock.mockResolvedValueOnce({ rows: [{ public: publicFlag }] });
}

beforeEach(() => {
  queryMock.mockReset();
  resolveClaimsMock.mockReset();
  hasAnyRoleMock.mockReset();
  resolveClaimsMock.mockResolvedValue({ role: "anon", raw: {} });
  hasAnyRoleMock.mockResolvedValue(false);
});

afterAll(async () => {
  await Promise.all(
    createdPaths.map((p) => fs.unlink(p).catch(() => {}))
  );
  // пустые каталоги не убираем — gitignored
});

describe("storage privacy fix: приватный бакет (public=false)", () => {
  it("public-путь → 404, файл не отдаётся даже при существовании на диске", async () => {
    await seedFile("messages", "a/b.png");
    bucketsRow(false);
    const res = await GET(req("GET"), ctxFor("object", "public", "messages", "a", "b.png"));
    expect(res.status).toBe(404);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe("NOT_FOUND");
  });

  it("HEAD public-путь приватного бакета → 404", async () => {
    await seedFile("chat", "x.png");
    bucketsRow(false);
    const res = await HEAD(req("HEAD"), ctxFor("object", "public", "chat", "x.png"));
    expect(res.status).toBe(404);
  });

  it("не-public путь: anon → 401", async () => {
    bucketsRow(false);
    const res = await GET(req("GET"), ctxFor("object", "documents", "contract.pdf"));
    expect(res.status).toBe(401);
  });

  it("не-public путь: аутентифицированный не-staff → 403", async () => {
    await seedFile("documents", "contract.pdf");
    bucketsRow(false);
    resolveClaimsMock.mockResolvedValue({ role: "authenticated", sub: "user-1", raw: {} });
    hasAnyRoleMock.mockResolvedValue(false);
    const res = await GET(req("GET", { authorization: "Bearer token" }), ctxFor("object", "documents", "contract.pdf"));
    expect(res.status).toBe(403);
    expect(hasAnyRoleMock).toHaveBeenCalledWith("user-1", ["MODERATOR", "ADMIN", "SUPER_ADMIN"]);
  });

  it("не-public путь: moderator → 200 + Cache-Control private, no-store", async () => {
    await seedFile("documents", "contract.pdf");
    bucketsRow(false);
    resolveClaimsMock.mockResolvedValue({ role: "authenticated", sub: "staff-1", raw: {} });
    hasAnyRoleMock.mockResolvedValue(true);
    const res = await GET(req("GET", { authorization: "Bearer token" }), ctxFor("object", "documents", "contract.pdf"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.text()).toBe("file-bytes");
  });

  it("не-public путь: service_role → 200 без запроса ролей", async () => {
    await seedFile("messages", "m.txt");
    bucketsRow(false);
    resolveClaimsMock.mockResolvedValue({ role: "service_role", raw: {} });
    const res = await GET(req("GET", { authorization: "Bearer service" }), ctxFor("object", "messages", "m.txt"));
    expect(res.status).toBe(200);
    expect(hasAnyRoleMock).not.toHaveBeenCalled();
  });

  it("PUT приватного бакета аутентифицированным не-staff → 403", async () => {
    bucketsRow(false);
    resolveClaimsMock.mockResolvedValue({ role: "authenticated", sub: "user-2", raw: {} });
    hasAnyRoleMock.mockResolvedValue(false);
    const res = await POST(
      req("POST", { authorization: "Bearer token", "content-type": "image/png" }, "bytes"),
      ctxFor("object", "chat", "att-forbidden.png")
    );
    expect(res.status).toBe(403);
  });

  it("PUT приватного бакета moderator → 200", async () => {
    bucketsRow(false);
    resolveClaimsMock.mockResolvedValue({ role: "authenticated", sub: "staff-2", raw: {} });
    hasAnyRoleMock.mockResolvedValue(true);
    const res = await POST(
      req("POST", { authorization: "Bearer token", "content-type": "image/png" }, "bytes"),
      ctxFor("object", "chat", "att-allowed.png")
    );
    expect(res.status).toBe(200);
    createdPaths.push(path.join(UPLOAD_ROOT, "chat", "att-allowed.png"));
  });

  it("DELETE приватного бакета не-staff → 403", async () => {
    await seedFile("documents", "do-not-delete.pdf");
    bucketsRow(false);
    resolveClaimsMock.mockResolvedValue({ role: "authenticated", sub: "user-3", raw: {} });
    hasAnyRoleMock.mockResolvedValue(false);
    const res = await DELETE(req("DELETE", { authorization: "Bearer token" }), ctxFor("object", "documents", "do-not-delete.pdf"));
    expect(res.status).toBe(403);
    // файл не удалён
    await expect(fs.readFile(path.join(UPLOAD_ROOT, "documents", "do-not-delete.pdf"))).resolves.toBeTruthy();
  });
});

describe("storage privacy fix: публичные и незарегистрированные бакеты (совместимость)", () => {
  it("public-путь публичного бакета → 200, Cache-Control public", async () => {
    await seedFile("product_images", "privacy-cake.png");
    bucketsRow(true);
    const res = await GET(req("GET"), ctxFor("object", "public", "product_images", "privacy-cake.png"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=3600");
  });

  it("незарегистрированный бакет: public-путь → прежнее поведение 200", async () => {
    await seedFile("brand-new", "logo.svg");
    queryMock.mockResolvedValueOnce({ rows: [] });
    const res = await GET(req("GET"), ctxFor("object", "public", "brand-new", "logo.svg"));
    expect(res.status).toBe(200);
  });

  it("незарегистрированный бакет: не-public путь anon → 401 (прежнее поведение)", async () => {
    queryMock.mockResolvedValueOnce({ rows: [] });
    const res = await GET(req("GET"), ctxFor("object", "brand-new", "logo.svg"));
    expect(res.status).toBe(401);
  });

  it("ошибка БД (недоступна storage.buckets) → прежнее поведение, не 500", async () => {
    await seedFile("product_images", "db-down-cake.png");
    queryMock.mockRejectedValueOnce(new Error("db down"));
    const res = await GET(req("GET"), ctxFor("object", "public", "product_images", "db-down-cake.png"));
    expect(res.status).toBe(200);
  });
});
