import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { useAppStore } from "@/lib/store";
import { StoreHydrator } from "./store-hydrator";

function AuthLabel() {
  const name = useAppStore((state) => state.user?.name);
  return <span>{name ?? "Войти"}</span>;
}

const roots: ReturnType<typeof hydrateRoot>[] = [];

afterEach(() => {
  act(() => roots.splice(0).forEach((root) => root.unmount()));
  localStorage.removeItem("conditera-storage");
});

describe("StoreHydrator", () => {
  it("rehydrates persisted auth only after the SSR tree has hydrated", async () => {
    localStorage.setItem("conditera-storage", JSON.stringify({
      state: {
        user: { id: "user-1", email: "customer@example.test", name: "Customer", roles: ["CUSTOMER"], createdAt: "2026-01-01" },
        isAuthenticated: true,
      },
      version: 0,
    }));

    const app = <><StoreHydrator /><AuthLabel /></>;
    const container = document.createElement("div");
    container.innerHTML = renderToString(app);
    expect(container.textContent).toBe("Войти");

    const recoverableErrors: unknown[] = [];
    await act(async () => {
      roots.push(hydrateRoot(container, app, {
        onRecoverableError: (error) => recoverableErrors.push(error),
      }));
    });

    expect(recoverableErrors).toEqual([]);
    expect(container.textContent).toBe("Customer");
  });
});
