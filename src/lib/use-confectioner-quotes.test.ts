/**
 * Gate 20 B3: мапперы реального конвейера запросов цен.
 *
 * Кондитер: GET /api/quotes?mode=confectioner → вкладка «Заявки»
 * (копейки → рубли; my_quote — ответ этого кондитера или null).
 * Покупатель: GET /api/quotes?mode=my → ответы кондитеров
 * (total_price копейки → рубли, имена обогащает сервер).
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/api-client", () => ({
  getSessionAuthHeaders: vi.fn().mockResolvedValue({}),
  getCsrfToken: vi.fn().mockResolvedValue(""),
}));
vi.mock("@/lib/store", () => ({
  useAppStore: vi.fn(() => null),
}));

import { mapApiQuoteRequest } from "./use-confectioner-quotes";
import { mapCustomerQuoteRequest } from "./use-customer-quotes";

describe("mapApiQuoteRequest (кондитер, Gate 20 B3)", () => {
  it("новая заявка: копейки → рубли, my_quote null", () => {
    const res = mapApiQuoteRequest({
      id: "qr-1",
      customer_name: "Ольга Иванова",
      product_type_label: "Торт",
      base: "Бисквит",
      filling: "Крем-чиз",
      servings: 12,
      city: "Тула",
      estimated_price: 350000, // копейки
      delivery_date: "2026-12-01",
      comment: "Хочу торт с машинкой",
      status: "sent",
      created_at: "2026-05-01T10:00:00Z",
      my_quote: null,
    });
    expect(res).toMatchObject({
      id: "qr-1",
      customerName: "Ольга Иванова",
      budget: 3500,
      city: "Тула",
      servings: 12,
      productLabel: "Торт",
    });
    expect(res.myQuote).toBeNull();
  });

  it("есть свой ответ: статус/цена в рублях; заявка с rejected-ответом читается", () => {
    const quoted = mapApiQuoteRequest({
      id: "qr-2",
      city: "Тула",
      estimated_price: 200000,
      status: "quoted",
      my_quote: {
        id: "cq-1",
        total_price: 225000,
        status: "pending",
        comment: "Готова!",
        created_at: "2026-05-01T12:00:00Z",
      },
    });
    expect(quoted.myQuote).toMatchObject({
      id: "cq-1",
      totalPriceRub: 2250,
      status: "pending",
    });

    const declined = mapApiQuoteRequest({
      id: "qr-3",
      city: "Тула",
      estimated_price: 0,
      my_quote: {
        id: "cq-2",
        total_price: 0,
        status: "rejected",
        comment: null,
        created_at: "2026-05-01T13:00:00Z",
      },
    });
    expect(declined.myQuote?.status).toBe("rejected");
    expect(declined.budget).toBe(0);
  });
});

describe("mapCustomerQuoteRequest (покупатель, Gate 20 B3)", () => {
  it("ответы кондитеров: total_price копейки → рубли, имя из серверного обогащения", () => {
    const res = mapCustomerQuoteRequest({
      id: "qr-1",
      product_type_label: "Торт",
      city: "Тула",
      estimated_price: 350000,
      status: "quoted",
      confectioner_quotes: [
        {
          id: "cq-1",
          confectioner_id: "conf_1",
          confectioner_name: "Торты от Анны",
          total_price: 360000,
          prep_days: 2,
          status: "pending",
        },
        {
          id: "cq-2",
          confectioner_id: "conf_2",
          confectioner_name: null,
          total_price: 0,
          status: "rejected",
        },
      ],
    });
    expect(res.budget).toBe(3500);
    expect(res.responses).toHaveLength(2);
    expect(res.responses[0]).toMatchObject({
      confectionerName: "Торты от Анны",
      totalPrice: 3600,
      prepDays: 2,
      status: "pending",
    });
    expect(res.responses[1]).toMatchObject({
      confectionerName: "Кондитер", // дефолт, если обогащение не нашлось
      totalPrice: 0,
      status: "rejected",
    });
  });

  it("без ответов — пустой массив responses (заявка ждёт)", () => {
    const res = mapCustomerQuoteRequest({
      id: "qr-2",
      city: "Тула",
      estimated_price: 120000,
      confectioner_quotes: null,
    });
    expect(res.responses).toEqual([]);
    expect(res.budget).toBe(1200);
  });
});
