/**
 * Тесты n8n.ts (Gate 19, Batch 1):
 *  - emitEvent формирует контракт {eventId, type, payload, occurredAt, source};
 *  - HTTP НЕ-2xx от n8n считается сбоем доставки → dead-letter (раньше молча терялся);
 *  - сетевой сбой → dead-letter, но никогда не бросает исключение;
 *  - без N8N_WEBHOOK_BASE_URL/N8N_BASE_URL — no-op (fetch не вызывается);
 *  - X-N8N-Secret передаётся при заданном N8N_WEBHOOK_SECRET.
 * Dead-letter пишет в audit_log через supabaseAdmin (мокаем модуль).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { emitEvent } from "./n8n";

const mockInsert = vi.fn().mockResolvedValue({ data: null, error: null });

vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: {
    from: vi.fn(() => ({ insert: mockInsert })),
  },
}));

const ORIGINAL_ENV = { ...process.env };

function setEnv(patch: Record<string, string | undefined>) {
  delete process.env.N8N_WEBHOOK_BASE_URL;
  delete process.env.N8N_BASE_URL;
  delete process.env.N8N_WEBHOOK_SECRET;
  Object.assign(process.env, patch);
}

describe("emitEvent (n8n)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockInsert.mockClear();
    mockInsert.mockResolvedValue({ data: null, error: null });
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    vi.unstubAllGlobals();
  });

  it("no-op без базового URL: fetch не вызывается, dead-letter не пишется", async () => {
    setEnv({});
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    await expect(emitEvent("order.created", { orderId: "o1" })).resolves.toBeUndefined();

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("2xx — доставка без dead-letter; контракт тела соблюдён", async () => {
    setEnv({ N8N_WEBHOOK_BASE_URL: "https://n8n.example.com/webhook", N8N_WEBHOOK_SECRET: "s3cret" });
    const fetchSpy = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);

    await expect(emitEvent("order.created", { orderId: "o1", total: 100 })).resolves.toBeUndefined();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://n8n.example.com/webhook/conditera-order.created");
    const headers = init.headers as Record<string, string>;
    expect(headers["X-N8N-Secret"]).toBe("s3cret");
    expect(headers["X-Event-Id"]).toBeTruthy();

    const body = JSON.parse(String(init.body));
    expect(body.type).toBe("order.created");
    expect(body.payload).toEqual({ orderId: "o1", total: 100 });
    expect(body.source).toBe("conditera");
    expect(body.eventId).toBe(headers["X-Event-Id"]);
    expect(typeof body.occurredAt).toBe("string");

    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("HTTP 500 от n8n — это сбой доставки: dead-letter записан с eventId", async () => {
    setEnv({ N8N_WEBHOOK_BASE_URL: "https://n8n.example.com/webhook" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 500, statusText: "Internal Server Error" })));

    await expect(emitEvent("refund.created", { refundId: "r1" })).resolves.toBeUndefined();

    expect(mockInsert).toHaveBeenCalledTimes(1);
    const [row] = mockInsert.mock.calls[0];
    expect(row.action).toBe("n8n.dead-letter");
    expect(row.entity_id).toBe("refund.created");
    expect(row.metadata.error).toContain("500");
    expect(row.metadata.eventId).toBeTruthy();
    expect(row.metadata.payload).toEqual({ refundId: "r1" });
  });

  it("сетевой сбой — dead-letter, без броска исключения", async () => {
    setEnv({ N8N_BASE_URL: "https://n8n.example.com" });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("connect ECONNREFUSED")));

    await expect(emitEvent("inventory.low", { itemId: "i1" })).resolves.toBeUndefined();

    expect(mockInsert).toHaveBeenCalledTimes(1);
    const [row] = mockInsert.mock.calls[0];
    expect(row.metadata.error).toContain("ECONNREFUSED");
    expect(row.metadata.eventId).toBeTruthy();
  });

  it("сбой самой dead-letter-записи не роняет emitEvent", async () => {
    setEnv({ N8N_WEBHOOK_BASE_URL: "https://n8n.example.com/webhook" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
    mockInsert.mockRejectedValueOnce(new Error("db down"));

    await expect(emitEvent("chat.message.created", { roomId: "c1" })).resolves.toBeUndefined();
  });
});
