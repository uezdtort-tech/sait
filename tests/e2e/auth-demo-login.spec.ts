import { test, expect, type Page } from "@playwright/test";

const BASE_URL = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const E2E_PASSWORD = process.env.E2E_AUTH_PASSWORD || "Demo123!";

async function signInThroughBrowser(
  page: Page,
  email: string,
  expectedRole: string
): Promise<void> {
  await page.goto(`${BASE_URL}/login`);

  await page.locator("#login-email").fill(email);
  await page.locator("#login-password").fill(E2E_PASSWORD);
  const loginForm = page.locator("form").filter({ has: page.locator("#login-email") });
  await loginForm.getByRole("button", { name: "Войти", exact: true }).click();

  await expect(page).toHaveURL(/\/dashboard(?:[/?#]|$)/, { timeout: 20_000 });

  // Проверяем не только смену URL: браузер должен получить серверную сессию
  // из httpOnly cookie и увидеть роль, которую выдал login API.
  const session = await page.evaluate(async () => {
    const response = await fetch("/api/auth/session", { credentials: "include" });
    return { status: response.status, body: await response.json() };
  });

  expect(session.status).toBe(200);
  expect(session.body.user?.email).toBe(email);
  expect(session.body.user?.roles).toContain(expectedRole);
}

test.describe("Browser sign-in — buyer and confectioner", () => {
  test("buyer signs in through the form and receives CUSTOMER session", async ({ page }) => {
    await signInThroughBrowser(page, "customer@demo.ru", "CUSTOMER");
  });

  test("confectioner signs in through the form and receives CONFECTIONER session", async ({ page }) => {
    await signInThroughBrowser(page, "confectioner@demo.ru", "CONFECTIONER");
  });
});
