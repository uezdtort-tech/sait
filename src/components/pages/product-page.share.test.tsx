/**
 * product-page.share.test.tsx — регрессия Gate 18.3 (fix D1).
 *
 * Дефект: кнопка «Поделиться» на карточке товара была no-op (без onClick),
 * при этом SPA-навигация не меняла URL — покупатель физически не мог
 * передать ссылку на товар.
 *
 * Контракт после фикса:
 *   1. Клик вызывает navigator.clipboard.writeText c /product?id=…
 *      (Web Share API в jsdom отсутствует → ветка clipboard);
 *   2. Пользователь получает toast-подтверждение;
 *   3. navigator.share, если доступен, используется вместо clipboard.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import type { Product } from "@/lib/types";

const PRODUCT_ID = "aaaaaaaa-0000-4000-8000-000000000001";
const MAIN_PHOTO = "/uploads/products/svadebnyy-tort-yagodnyy-barhat.png";
const TITLE = "Свадебный торт «Ягодный бархат»";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

// --- Мок store: ProductPage читает nav/products/confectioners/... ---
const storeState = {
  nav: { view: "product", params: { id: PRODUCT_ID } },
  products: [],
  confectioners: [],
  favorites: [] as string[],
  addToCart: vi.fn(),
  toggleFavorite: vi.fn(),
  navigate: vi.fn(),
  setChatOpen: vi.fn(),
};

vi.mock("@/lib/store", () => ({
  useAppStore: (selector: (s: typeof storeState) => unknown) => selector(storeState),
}));

// --- Мок хука карточки ---
let detailResult: {
  data: { product: Product | null; reviews: never[] };
  isFetching: boolean;
  isLoading: boolean;
};

vi.mock("@/lib/supabase/use-marketplace", () => ({
  useLiveProductDetail: vi.fn(() => detailResult),
}));

// --- Заглушки дочерних блоков (не входят в контракт теста) ---
vi.mock("@/components/marketplace/cross-sell-block", () => ({ CrossSellBlock: () => null }));
vi.mock("@/components/marketplace/similar-products", () => ({ SimilarProductsBlock: () => null }));
vi.mock("@/components/dashboard/customer-features-tabs", () => ({ VideoReviewsSection: () => null }));
vi.mock("@/components/ai/ai-ask-product", () => ({ AiAskProduct: () => null }));
vi.mock("@/components/ui/enhanced-components", () => ({
  StickyAddToCart: () => null,
  addRecentlyViewed: vi.fn(),
}));
vi.mock("@/components/marketplace/ar-viewer", () => ({ ARViewer: () => null }));
vi.mock("@/components/layout/breadcrumbs", () => ({ Breadcrumbs: () => null }));
vi.mock("@/components/products/product-media-gallery", () => ({
  ProductMediaGallery: () => null,
}));

const fetchMock = vi.fn(async () =>
  new Response(JSON.stringify({ slices: [], total: 0 }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  }),
);
vi.stubGlobal("fetch", fetchMock);

function productFixture(): Product {
  return {
    id: PRODUCT_ID,
    title: TITLE,
    slug: "svadebnyy-tort-yagodnyy-barhat",
    description: "Описание товара",
    price: 8900,
    category: "cakes",
    images: [MAIN_PHOTO],
    media: [],
    confectionerId: "confectioner-uuid",
    rating: 4.9,
    reviewsCount: 3,
    isAvailable: true,
  } as Product;
}

describe("ProductPage: кнопка «Поделиться» (Gate 18.3 fix D1)", () => {
  const writeText = vi.fn<(text: string) => Promise<void>>();

  beforeEach(() => {
    vi.clearAllMocks();
    detailResult = {
      data: { product: productFixture(), reviews: [] },
      isFetching: false,
      isLoading: false,
    };
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
      writable: true,
    });
    // jsdom не имеет navigator.share — ветка clipboard
    Object.defineProperty(navigator, "share", {
      value: undefined,
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    cleanup();
  });

  async function renderPage() {
    const { ProductPage } = await import("./product-page");
    render(<ProductPage />);
    await waitFor(() => expect(screen.getByText(TITLE)).toBeTruthy());
  }

  it("клик по «Поделиться» копирует /product?id=… в буфер и подтверждает toast", async () => {
    await renderPage();
    writeText.mockResolvedValueOnce(undefined);

    fireEvent.click(screen.getByRole("button", { name: "Поделиться" }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(`/product?id=${PRODUCT_ID}`);
    });
    expect(toast.success).toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("ошибка копирования не маскируется — показывается error-toast со ссылкой", async () => {
    await renderPage();
    writeText.mockRejectedValueOnce(new Error("denied"));

    fireEvent.click(screen.getByRole("button", { name: "Поделиться" }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalled();
    });
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("если доступен navigator.share — используется он, clipboard не трогается", async () => {
    await renderPage();
    const share = vi.fn<(d: ShareData) => Promise<void>>().mockResolvedValueOnce(undefined);
    Object.defineProperty(navigator, "share", {
      value: share,
      configurable: true,
      writable: true,
    });

    fireEvent.click(screen.getByRole("button", { name: "Поделиться" }));

    await waitFor(() => {
      expect(share).toHaveBeenCalledWith({ title: TITLE, url: `/product?id=${PRODUCT_ID}` });
    });
    expect(writeText).not.toHaveBeenCalled();
  });
});
