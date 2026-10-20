/**
 * Gate 19 (Batch 2): server-side resolution provider_role в POST /api/services.
 * Раньше роль приходила от клиента без проверки — провайдер мог пометить
 * объявление чужой ролью (данные ломали фильтры/профили провайдеров).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const mockGetUserRoles = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: { from: vi.fn() },
}));

vi.mock("@/lib/role-guards", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/role-guards")>();
  return {
    ...actual,
    getUserRoles: (...args: string[]) => mockGetUserRoles(...args),
  };
});

import { resolveProviderRole, SERVICE_PROVIDER_ROLES } from "./route";

describe("resolveProviderRole (Gate 19)", () => {
  beforeEach(() => {
    mockGetUserRoles.mockReset();
  });

  it("принимает запрошенную роль, если она реально есть у пользователя", async () => {
    mockGetUserRoles.mockResolvedValue(["FOOD_SERVICE", "CUSTOMER"]);
    await expect(resolveProviderRole("u1", "FOOD_SERVICE")).resolves.toBe("FOOD_SERVICE");
  });

  it("отклоняет чужую роль и подставляет первую провайдерскую роль пользователя", async () => {
    mockGetUserRoles.mockResolvedValue(["FLORIST"]);
    await expect(resolveProviderRole("u2", "VENUE_OWNER")).resolves.toBe("FLORIST");
  });

  it("FLORIST входит в SERVICE_PROVIDER_ROLES", () => {
    expect(SERVICE_PROVIDER_ROLES).toContain("FLORIST");
  });

  it("без провайдерских ролей — исторический дефолт ANIMATOR_AGENCY", async () => {
    mockGetUserRoles.mockResolvedValue(["CUSTOMER"]);
    await expect(resolveProviderRole("u3", undefined)).resolves.toBe("ANIMATOR_AGENCY");
  });

  it("нестроковое значение provider_role игнорируется", async () => {
    mockGetUserRoles.mockResolvedValue(["KIDS_CLUB"]);
    await expect(resolveProviderRole("u4", { role: "ADMIN" })).resolves.toBe("KIDS_CLUB");
  });
});
