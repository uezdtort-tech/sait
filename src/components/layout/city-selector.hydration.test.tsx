import { act, type ReactNode } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CitySelector } from "./city-selector";

const current = vi.hoisted(() => ({ isDetecting: false }));

vi.mock("@/hooks/use-city", () => ({
  useCurrentCity: () => ({ city: null, isDetecting: current.isDetecting }),
}));
vi.mock("@/lib/city-store", () => {
  const state = { selectorOpen: false, setSelectorOpen: () => {}, initFromCookies: () => {} };
  const useCityStore = (selector: (value: typeof state) => unknown) => selector(state);
  useCityStore.getState = () => state;
  return { useCityStore };
});
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/components/layout/city-selector-content", () => ({ CitySelectorContent: () => null }));
vi.mock("@/components/ui/popover", () => ({
  Popover: ({ children }: { children: ReactNode }) => <>{children}</>,
  PopoverTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  PopoverContent: () => null,
}));
vi.mock("@/components/ui/sheet", () => ({
  Sheet: ({ children }: { children: ReactNode }) => <>{children}</>,
  SheetTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  SheetContent: () => null,
  SheetHeader: ({ children }: { children: ReactNode }) => <>{children}</>,
  SheetTitle: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

const roots: ReturnType<typeof hydrateRoot>[] = [];
afterEach(() => {
  act(() => roots.splice(0).forEach((root) => root.unmount()));
  current.isDetecting = false;
});

describe("CitySelector hydration", () => {
  it("keeps the neutral SSR tree until hydration completes if city detection starts early", async () => {
    current.isDetecting = false;
    const container = document.createElement("div");
    container.innerHTML = renderToString(<CitySelector />);
    expect(container.textContent).toContain("Выберите город");

    // CityConfirmBanner can update this shared state before this streamed
    // boundary hydrates. The first client tree must still match the SSR tree.
    current.isDetecting = true;
    const recoverableErrors: unknown[] = []
    await act(async () => {
      roots.push(hydrateRoot(container, <CitySelector />, {
        onRecoverableError: (error) => recoverableErrors.push(error),
      }));
    });

    expect(recoverableErrors).toEqual([]);
    expect(container.querySelector('[aria-label="Определяем город"]')).not.toBeNull();
  });
});
