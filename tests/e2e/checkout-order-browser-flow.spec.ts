// @ts-nocheck
import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

const BASE_URL = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const DEMO_PASSWORD = process.env.E2E_AUTH_PASSWORD || "Demo123!";
const CONFECTIONER_ID = "11111111-1111-4111-8111-111111111101";
const PRODUCT_ID = "aaaaaaaa-0000-4000-8000-000000000001";
const BERRIES_ITEM_ID = "aaaaaaaa-0000-4000-8000-0000000009f1";

async function signIn(page: Page, email: string, expectedRole: string): Promise<void> {
  await page.goto(`${BASE_URL}/login`);
  await page.locator("#login-email").fill(email);
  await page.locator("#login-password").fill(DEMO_PASSWORD);
  const form = page.locator("form").filter({ has: page.locator("#login-email") });
  await form.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard(?:[/?#]|$)/, { timeout: 20_000 });
  const session = await page.evaluate(async () => {
    const response = await fetch("/api/auth/session", { credentials: "include" });
    return { status: response.status, body: await response.json() };
  });
  expect(session.status).toBe(200);
  expect(session.body.user?.email).toBe(email);
  expect(session.body.user?.roles).toContain(expectedRole);
  await expect(page.getByRole("dialog")).toBeHidden({ timeout: 5_000 });
}

test.describe("Сквозной заказ: покупатель → кабинет кондитера", () => {
  test("покупатель оформляет заказ через интерфейс, кондитер подтверждает его в своём кабинете", async ({ browser }) => {
    // Повторяем только безопасные E2E-fixtures order-lifecycle-verify:
    // временно задаём срок производства и запас ингредиента для seed-торта.
    // Сохраняем исходные значения и обязательно восстанавливаем их в finally.
    const db = new Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    const productBefore = await db.query(
      "SELECT production_time_hours FROM public.products WHERE id = $1::uuid",
      [PRODUCT_ID]
    );
    expect(productBefore.rowCount).toBe(1);
    const originalProductionHours = productBefore.rows[0].production_time_hours;
    const berriesBefore = await db.query(
      "SELECT quantity, is_active FROM public.inventory_items WHERE id = $1::uuid",
      [BERRIES_ITEM_ID]
    );
    const berriesExisted = berriesBefore.rowCount > 0;
    const originalBerries = berriesExisted ? berriesBefore.rows[0].quantity : null;
    const originalBerriesActive = berriesExisted ? berriesBefore.rows[0].is_active : null;

    try {
      if (originalProductionHours == null) {
        await db.query(
          "UPDATE public.products SET production_time_hours = 6 WHERE id = $1::uuid",
          [PRODUCT_ID]
        );
      }
      if (berriesExisted) {
        await db.query(
          "UPDATE public.inventory_items SET quantity = 5, is_active = true WHERE id = $1::uuid",
          [BERRIES_ITEM_ID]
        );
      } else {
        await db.query(
          `INSERT INTO public.inventory_items
             (id, owner_id, name, category, quantity, unit, min_quantity, cost_per_unit, supplier, is_active)
           VALUES ($1::uuid, $2::uuid, 'Ягоды', 'ingredient', 5, 'кг', 1, 900, 'e2e-fixture', true)`,
          [BERRIES_ITEM_ID, CONFECTIONER_ID]
        );
      }

    const context = await browser.newContext();
    const buyerPage = await context.newPage();

    await signIn(buyerPage, "customer@demo.ru", "CUSTOMER");

    // Берём опубликованный товар именно тестового кондитера из реального API,
    // чтобы checkout и привязка заказа проверялись на данных текущего seed.
    const productsResponse = await buyerPage.request.get(
      `${BASE_URL}/api/products?confectionerId=${CONFECTIONER_ID}&limit=10&sort=popular`
    );
    expect(productsResponse.status()).toBe(200);
    const productsBody = await productsResponse.json() as {
      products?: Array<Record<string, unknown>>;
    };
    const source = productsBody.products?.find((item) =>
      item.id === PRODUCT_ID &&
      item.status === "published" &&
      (item.confectioner_id === CONFECTIONER_ID ||
        (item.confectioner as { id?: string } | null)?.id === CONFECTIONER_ID)
    );
    expect(source, "В seed должен быть опубликован товар «Ягодный бархат» с production-рецептом").toBeTruthy();

    const product = {
      id: String(source!.id),
      title: String(source!.title),
      slug: String(source!.slug || source!.id),
      description: String(source!.description || ""),
      price: Number(source!.price),
      category: "cakes",
      images: Array.isArray(source!.images) ? source!.images : [],
      confectionerId: CONFECTIONER_ID,
      rating: Number(source!.rating_average || 0),
      reviewsCount: Number(source!.reviews_count || 0),
      available: true,
    };
    expect(product.price).toBeGreaterThan(0);

    // Подготавливаем корзину через тот же persist-формат Zustand, который
    // использует приложение. Это работает и на production build CI, где
    // dev-only window bridge намеренно отсутствует.
    await buyerPage.evaluate((item) => {
      const storageKey = "conditera-storage";
      const persisted = JSON.parse(localStorage.getItem(storageKey) || '{"state":{},"version":0}');
      persisted.state = {
        ...(persisted.state || {}),
        cart: [{
          itemId: `e2e-${item.id}`,
          productId: item.id,
          title: item.title,
          image: item.images[0] || "",
          price: item.price,
          quantity: 1,
          confectionerId: item.confectionerId,
        }],
      };
      localStorage.setItem(storageKey, JSON.stringify(persisted));
    }, product);

    await buyerPage.goto(`${BASE_URL}/checkout`);
    await expect(buyerPage.getByRole("heading", { name: "Оформление заказа" })).toBeVisible();

    await buyerPage.locator("#checkout-recipient-name").fill("Тестовый покупатель");
    await buyerPage.locator("#checkout-recipient-phone").fill("+7 999 123-45-67");
    await buyerPage.getByRole("button", { name: /Самовывоз/ }).click();
    await buyerPage.locator("#checkout-city").fill("Москва");
    await buyerPage.getByRole("button", { name: "Продолжить", exact: true }).click();
    await expect(buyerPage.getByRole("heading", { name: "Подтверждение заказа" })).toBeVisible();

    const checkoutResponsePromise = buyerPage.waitForResponse((response) =>
      response.url().includes("/api/checkout") && response.request().method() === "POST"
    );
    await buyerPage.getByRole("button", { name: /Оплатить/ }).click();
    const checkoutResponse = await checkoutResponsePromise;
    expect(checkoutResponse.status()).toBe(200);
    const checkout = await checkoutResponse.json() as {
      orderId: string;
      orderNumber: string;
      total: number;
      isStub: boolean;
      paymentUrl?: string;
    };
    expect(checkout.orderId).toBeTruthy();
    expect(checkout.orderNumber).toMatch(/^UK-/);
    expect(checkout.total).toBeGreaterThan(0);
    expect(checkout.isStub).toBe(true);
    expect(checkout.paymentUrl).toContain(`/checkout/success?orderId=${checkout.orderId}`);
    await expect(buyerPage.getByRole("heading", { name: "Заказ оформлен!" })).toBeVisible();
    await expect(buyerPage.getByText(checkout.orderNumber)).toBeVisible();

    const buyerOrderBefore = await buyerPage.evaluate(async (orderId) => {
      const response = await fetch(`/api/orders/${orderId}`, { credentials: "include" });
      return { status: response.status, body: await response.json() };
    }, checkout.orderId);
    expect(buyerOrderBefore.status).toBe(200);
    expect(buyerOrderBefore.body.order.status).toBe("PENDING");
    const payment = Array.isArray(buyerOrderBefore.body.order.payment)
      ? buyerOrderBefore.body.order.payment[0]
      : buyerOrderBefore.body.order.payment;
    expect(payment).toBeTruthy();
    expect(Number(payment.amount)).toBeCloseTo(checkout.total, 2);
    expect(payment.status).toBe("pending");

    // Отдельная страница и отдельный browser context изолируют сессию продавца
    // от покупателя; проверяем не API напрямую, а вкладку «Заказы» и действие.
    const sellerContext = await browser.newContext();
    const sellerPage = await sellerContext.newPage();
    await signIn(sellerPage, "confectioner@demo.ru", "CONFECTIONER");
    await sellerPage.getByRole("button", { name: "Заказы", exact: true }).click();
    // Dashboard session hydration must not reopen the login modal over the
    // seller workspace after the initial sign-in has completed.
    await expect(sellerPage.getByRole("dialog")).toBeHidden({ timeout: 5_000 });

    const orderCard = sellerPage.locator("div").filter({
      hasText: checkout.orderNumber,
    }).filter({ has: sellerPage.getByRole("button", { name: "Подтвердить" }) }).first();
    await expect(orderCard).toBeVisible({ timeout: 20_000 });
    await orderCard.getByRole("button", { name: "Подтвердить", exact: false }).click();

    const statusResponse = await sellerPage.waitForResponse((response) =>
      response.url().includes(`/api/orders/${checkout.orderId}`) &&
      response.request().method() === "PATCH"
    );
    expect(statusResponse.status()).toBe(200);
    await expect(sellerPage.getByText(checkout.orderNumber)).toBeVisible();

    const verifiedOrder = await sellerPage.evaluate(async (orderId) => {
      const response = await fetch(`/api/orders/${orderId}`, { credentials: "include" });
      return { status: response.status, body: await response.json() };
    }, checkout.orderId);
    expect(verifiedOrder.status).toBe(200);
    expect(verifiedOrder.body.order?.status || verifiedOrder.body.status).toBe("CONFIRMED");

    const buyerOrderAfter = await buyerPage.evaluate(async (orderId) => {
      const response = await fetch(`/api/orders/${orderId}`, { credentials: "include" });
      return { status: response.status, body: await response.json() };
    }, checkout.orderId);
    expect(buyerOrderAfter.status).toBe(200);
    expect(buyerOrderAfter.body.order.status).toBe("CONFIRMED");

    await sellerContext.close();
    await context.close();
    } finally {
      if (originalProductionHours == null) {
        await db.query(
          "UPDATE public.products SET production_time_hours = NULL WHERE id = $1::uuid",
          [PRODUCT_ID]
        ).catch(() => {});
      }
      if (berriesExisted) {
        await db.query(
          "UPDATE public.inventory_items SET quantity = $2, is_active = $3 WHERE id = $1::uuid",
          [BERRIES_ITEM_ID, originalBerries, originalBerriesActive]
        ).catch(() => {});
      } else {
        await db.query(
          "DELETE FROM public.inventory_items WHERE id = $1::uuid",
          [BERRIES_ITEM_ID]
        ).catch(() => {});
      }
      await db.end();
    }
  });
});
