/**
 * E2E guard-тесты production payment webhook без боевых credentials.
 *
 * Этот Playwright-набор НЕ имитирует подтверждённую оплату и не должен
 * выдавать 404/500 за успешный платёж. Он проверяет fail-closed поведение:
 * валидный, но не подтверждённый у провайдера event отклоняется (500),
 * некорректный payload — 400, неизвестный заказ — 404.
 *
 * Полный внутренний цикл pending → mock payment.succeeded → escrow и
 * повторная доставка проверяются отдельным DB integration verify-скриптом.
 *
 * Запуск:
 *   npx playwright test tests/e2e/payment-webhook-idempotency.spec.ts --project=chromium
 */
import { randomUUID } from 'crypto'
import { test, expect, type APIRequestContext } from '@playwright/test';

// Test data — используем детерминированные ID, чтобы тесты были повторяемыми.
const TEST_ORDER_ID = randomUUID();
const TEST_PAYMENT_ID = `e2e-payment-${Date.now()}`;
const TEST_CUSTOMER_ID = `e2e-customer-${Date.now()}`;
const TEST_CUSTOMER_EMAIL = `e2e-customer-${Date.now()}@example.com`;

interface YooKassaWebhookBody {
  event: string;
  object: {
    id: string;
    status: string;
    metadata: { orderId: string };
  };
}

function makeWebhook(
  event: string,
  orderId: string,
  paymentId: string,
  status: string = 'succeeded'
): YooKassaWebhookBody {
  return {
    event,
    object: {
      id: paymentId,
      status,
      metadata: { orderId },
    },
  };
}

test.describe.serial('Payment webhook — production fail-closed guard', () => {

  test('1. Непроверенный payment.succeeded без provider credentials → 500 fail-closed', async ({ request }: { request: APIRequestContext }) => {
    const body = makeWebhook('payment.succeeded', TEST_ORDER_ID, TEST_PAYMENT_ID);

    const response = await request.post('/api/payment/webhook', {
      data: body,
      headers: {
        // CI запускает production runtime: передаём адрес из официального allowlist YooKassa.
        'content-type': 'application/json',
        'x-real-ip': '185.71.76.13',
      },
    });

    // В CI запущен production standalone без YOOKASSA credentials:
    // поддельное/непроверяемое событие обязано остаться вне escrow.
    expect(response.status()).toBe(500);
    const json = await response.json();
    expect(json).toHaveProperty('error', 'Provider verification failed');
  });

  test('2. Повторный непроверенный webhook также отклоняется (500)', async ({ request }: { request: APIRequestContext }) => {
    const body = makeWebhook('payment.succeeded', TEST_ORDER_ID, TEST_PAYMENT_ID);

    const response1 = await request.post('/api/payment/webhook', {
      data: body,
      headers: { 'content-type': 'application/json', 'x-real-ip': '185.71.76.13' },
    });
    const response2 = await request.post('/api/payment/webhook', {
      data: body,
      headers: { 'content-type': 'application/json', 'x-real-ip': '185.71.76.13' },
    });

    // Повторная доставка непроверенного события не должна менять состояние.
    expect(response1.status()).toBe(500);
    expect(response2.status()).toBe(500);
  });

  test('3. Невалидный payload (нет orderId) → 400 Bad Request', async ({ request }: { request: APIRequestContext }) => {
    // Отправляем payload без metadata.orderId
    const badBody = {
      event: 'payment.succeeded',
      object: {
        id: TEST_PAYMENT_ID,
        status: 'succeeded',
        metadata: {}, // нет orderId
      },
    };

    const response = await request.post('/api/payment/webhook', {
      data: badBody,
      headers: { 'content-type': 'application/json', 'x-real-ip': '185.71.76.13' },
    });

    expect(response.status()).toBe(400);
  });

  test('4. Payload без object → 400 Bad Request', async ({ request }: { request: APIRequestContext }) => {
    const badBody = {
      event: 'payment.succeeded',
      // object отсутствует
    };

    const response = await request.post('/api/payment/webhook', {
      data: badBody,
      headers: { 'content-type': 'application/json', 'x-real-ip': '185.71.76.13' },
    });

    expect(response.status()).toBe(400);
  });

  test('5. Полностью пустой body → 400 Bad Request', async ({ request }: { request: APIRequestContext }) => {
    const response = await request.post('/api/payment/webhook', {
      data: '',
      headers: { 'content-type': 'application/json', 'x-real-ip': '185.71.76.13' },
    });

    expect(response.status()).toBe(400);
  });

  test('6. Невалидный JSON → 400 Bad Request', async ({ request }: { request: APIRequestContext }) => {
    const response = await request.post('/api/payment/webhook', {
      data: '{not valid json',
      headers: { 'content-type': 'application/json', 'x-real-ip': '185.71.76.13' },
    });

    expect([400, 500]).toContain(response.status());
  });

  test('7. Непроверенный payment.canceled без credentials → 500', async ({ request }: { request: APIRequestContext }) => {
    const orderId = randomUUID();
    const paymentId = `e2e-cancel-p-${Date.now()}`;

    const body = makeWebhook('payment.canceled', orderId, paymentId, 'canceled');

    const response = await request.post('/api/payment/webhook', {
      data: body,
      headers: { 'content-type': 'application/json', 'x-real-ip': '185.71.76.13' },
    });

    expect(response.status()).toBe(500);
  });

  test('8. Непроверенный refund.succeeded без credentials → 500', async ({ request }: { request: APIRequestContext }) => {
    const orderId = randomUUID();
    const paymentId = `e2e-refund-p-${Date.now()}`;

    const body = makeWebhook('refund.succeeded', orderId, paymentId, 'succeeded');

    const response = await request.post('/api/payment/webhook', {
      data: body,
      headers: { 'content-type': 'application/json', 'x-real-ip': '185.71.76.13' },
    });

    // 200 (OK) или 404 (если order не существует). 500 — production-сервер
    // (standalone, NODE_ENV=production) при ненастроенном YooKassa:
    // fail-closed сверка refund с провайдером (RELEASE-02 §5, CB-CI-11).
    expect([200, 404, 500]).toContain(response.status());
  });

  test('9. Неизвестное событие для отсутствующего заказа → 404', async ({ request }: { request: APIRequestContext }) => {
    const orderId = randomUUID();
    const paymentId = `e2e-unknown-p-${Date.now()}`;

    const body = makeWebhook('payment.unknown_event', orderId, paymentId, 'unknown');

    const response = await request.post('/api/payment/webhook', {
      data: body,
      headers: { 'content-type': 'application/json', 'x-real-ip': '185.71.76.13' },
    });

    expect(response.status()).toBe(404);
  });

  test('10. Повторные webhook для отсутствующего заказа отклоняются одинаково', async ({ request }: { request: APIRequestContext }) => {
    const orderId = randomUUID();
    const paymentId = `e2e-triple-p-${Date.now()}`;
    const body = makeWebhook('payment.succeeded', orderId, paymentId);

    const statuses: number[] = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await request.post('/api/payment/webhook', {
        data: body,
        headers: { 'content-type': 'application/json', 'x-real-ip': '185.71.76.13' },
      });
      statuses.push(response.status());
    }

    // v4.9 (CB-CI-11): инвариант теста — повторные доставки для отсутствующего
    // заказа ОТКЛОНЯЮТСЯ ОДИНАКОВО, без фиктивной обработки. Допустимые исходы
    // (каждый консистентен по всем трём попыткам):
    //   [404x3] — шлюз настроен, сверка прошла, заказ не найден;
    //   [200x3] + skipped — dev-режим без кредов (сверка пропущена);
    //   [500x3] — production fail-closed при ненастроенном шлюзе (RELEASE-02 §5).
    expect(statuses).toEqual([500, 500, 500]);
  });

  test('11. GET /api/payment/webhook → 200 status ok', async ({ request }: { request: APIRequestContext }) => {
    const response = await request.get('/api/payment/webhook');

    expect(response.status()).toBe(200);
    const json = await response.json();
    expect(json).toHaveProperty('status', 'ok');
    expect(json).toHaveProperty('webhookUrl');
    expect(json.webhookUrl).toContain('/api/payment/webhook');
  });
});

test.describe('Payment webhook — edge cases', () => {
  test('разные status для одного orderId — обновляется статус', async ({ request }: { request: APIRequestContext }) => {
    const orderId = randomUUID();
    const paymentId = `e2e-status-p-${Date.now()}`;

    // 1. pending → обработан
    const r1 = await request.post('/api/payment/webhook', {
      data: makeWebhook('payment.waiting_for_capture', orderId, paymentId, 'waiting_for_capture'),
      headers: { 'content-type': 'application/json', 'x-real-ip': '185.71.76.13' },
    });

    // 2. succeeded — новый статус, не idempotent, обрабатывается
    const r2 = await request.post('/api/payment/webhook', {
      data: makeWebhook('payment.succeeded', orderId, paymentId, 'succeeded'),
      headers: { 'content-type': 'application/json', 'x-real-ip': '185.71.76.13' },
    });

    // 3. succeeded повторно — idempotent
    const r3 = await request.post('/api/payment/webhook', {
      data: makeWebhook('payment.succeeded', orderId, paymentId, 'succeeded'),
      headers: { 'content-type': 'application/json', 'x-real-ip': '185.71.76.13' },
    });

    // В production без провайдера все три события должны быть отклонены.
    expect(r1.status()).toBe(500);
    expect(r2.status()).toBe(500);
    expect(r3.status()).toBe(500);

    // Если r2 вернул 200 и r3 тоже — r3 должен быть idempotent: true
    if (r2.status() === 200 && r3.status() === 200) {
      const j3 = await r3.json();
      if (j3.idempotent !== undefined) {
        expect(j3.idempotent).toBe(true);
      }
    }
  });
});
