/**
 * Тесты src/lib/cron-runs.ts (Gate 20 G8/G9): журнал прогонов cron
 * в site_settings (key "cron_runs"), лимит 50 записей, best-effort чтение.
 *
 * @vitest-environment node
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

type SettingsRow = { key: string; value: string } | null;

const state = {
  row: null as SettingsRow,
  upserts: [] as Array<Record<string, unknown>>,
  upsertError: null as { message: string } | null,
};

vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: {
    from: vi.fn((table: string) => {
      if (table !== "site_settings") throw new Error(`unexpected table ${table}`);
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({ data: state.row, error: null }),
          }),
        }),
        upsert: (payload: Record<string, unknown>) => {
          state.upserts.push(payload);
          if (state.upsertError) return Promise.resolve({ error: state.upsertError });
          state.row = { key: String(payload.key), value: String(payload.value) };
          return Promise.resolve({ error: null });
        },
      };
    }),
  },
}));

import { loadCronRuns, recordCronRun, CRON_RUNS_MAX_LOGS } from "./cron-runs";

beforeEach(() => {
  state.row = null;
  state.upserts.length = 0;
  state.upsertError = null;
});

describe("cron-runs — журнал прогонов cron (Gate 20 G8/G9)", () => {
  it("пустой журнал → loadCronRuns = []", async () => {
    expect(await loadCronRuns()).toEqual([]);
  });

  it("recordCronRun добавляет запись с timestamp наверх списка", async () => {
    await recordCronRun({ workflow: "auto-approve", status: "success", sent: 3 });
    const runs = await loadCronRuns();
    expect(runs).toHaveLength(1);
    expect(runs[0].workflow).toBe("auto-approve");
    expect(runs[0].sent).toBe(3);
    expect(typeof runs[0].timestamp).toBe("string");
  });

  it("лимит журнала: старые записи вытесняются после CRON_RUNS_MAX_LOGS", async () => {
    for (let i = 0; i < CRON_RUNS_MAX_LOGS + 10; i++) {
      await recordCronRun({ workflow: `wf-${i}`, status: "success" });
    }
    const runs = await loadCronRuns();
    expect(runs).toHaveLength(CRON_RUNS_MAX_LOGS);
    // новейшая — наверх, самая старая вытеснена
    expect(runs[0].workflow).toBe(`wf-${CRON_RUNS_MAX_LOGS + 9}`);
    expect(runs.some((r) => r.workflow === "wf-0")).toBe(false);
  });

  it("ошибка upsert → throw (решение о критичности — за вызывающим)", async () => {
    state.upsertError = { message: "upsert failed" };
    await expect(
      recordCronRun({ workflow: "escrow-release", status: "success" })
    ).rejects.toBeTruthy();
  });

  it("невалидный JSON в site_settings → loadCronRuns = [] (best-effort)", async () => {
    state.row = { key: "cron_runs", value: "not-json" };
    expect(await loadCronRuns()).toEqual([]);
  });
});
