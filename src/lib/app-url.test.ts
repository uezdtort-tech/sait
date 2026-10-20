/**
 * Тесты src/lib/app-url.ts (Gate 20 G9.7): единый базовый URL приложения
 * env (NEXT_PUBLIC_APP_URL → APP_URL) → origin входящего запроса;
 * хардкод localhost запрещён в prod-пути.
 *
 * @vitest-environment node
 */
import { describe, it, expect, afterEach } from "vitest";
import { resolveAppBaseUrl, originFromRequest } from "./app-url";

const SAVED_ENV = { ...process.env };

afterEach(() => {
  process.env.NEXT_PUBLIC_APP_URL = SAVED_ENV.NEXT_PUBLIC_APP_URL;
  process.env.APP_URL = SAVED_ENV.APP_URL;
  process.env.NODE_ENV = SAVED_ENV.NODE_ENV;
});

function req(headers: Record<string, string> = {}, url = "http://internal-host:3000/api/x"): Request {
  return new Request(url, { headers });
}

describe("resolveAppBaseUrl (Gate 20 G9.7)", () => {
  it("NEXT_PUBLIC_APP_URL имеет приоритет над APP_URL", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://app.example.ru";
    process.env.APP_URL = "https://other.example.ru";
    process.env.NODE_ENV = "production";
    expect(resolveAppBaseUrl(req())).toBe("https://app.example.ru");
  });

  it("APP_URL используется при отсутствии NEXT_PUBLIC_APP_URL", () => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    process.env.APP_URL = "https://app.example.ru";
    process.env.NODE_ENV = "production";
    expect(resolveAppBaseUrl(req())).toBe("https://app.example.ru");
  });

  it("production + localhost в env → игнорируется, берётся origin запроса", () => {
    process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
    process.env.NODE_ENV = "production";
    expect(
      resolveAppBaseUrl(req({ "x-forwarded-host": "conditera.ru", "x-forwarded-proto": "https" }))
    ).toBe("https://conditera.ru");
  });

  it("dev + localhost в env → разрешён (превью/dev-стек)", () => {
    process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
    process.env.NODE_ENV = "development";
    expect(resolveAppBaseUrl(req())).toBe("http://localhost:3000");
  });

  it("невалидный env → origin запроса (fail-open с warn)", () => {
    process.env.NEXT_PUBLIC_APP_URL = "::not-a-url";
    process.env.NODE_ENV = "production";
    expect(resolveAppBaseUrl(req({ host: "conditera.ru" }))).toBe("https://conditera.ru");
  });

  it("без env — origin из x-forwarded-host/proto", () => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.APP_URL;
    process.env.NODE_ENV = "production";
    expect(
      resolveAppBaseUrl(req({ "x-forwarded-host": "preview.conditera.ru", "x-forwarded-proto": "https" }))
    ).toBe("https://preview.conditera.ru");
  });

  it("без env и без forwarded — host заголовок; localhost-хост → http", () => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.APP_URL;
    process.env.NODE_ENV = "development";
    expect(originFromRequest(req({ host: "localhost:3030" }))).toBe("http://localhost:3030");
    expect(originFromRequest(req({ host: "conditera.ru" }))).toBe("https://conditera.ru");
  });

  it("без request → пустая строка (относительные ссылки)", () => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.APP_URL;
    expect(resolveAppBaseUrl()).toBe("");
  });
});
