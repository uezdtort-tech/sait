/**
 * cron-runs.ts — журнал прогонов cron-workflow (site_settings, key "cron_runs").
 *
 * Единая точка записи/чтения для:
 *   • POST/GET /api/cron/status — внешние n8n-воркфлоу (auth по CRON_SECRET);
 *   • серверных cron-роутов — ПРЯМОЙ вызов вместо HTTP self-call через
 *     NEXT_PUBLIC_APP_URL (Gate 20 G9.8): self-call зависел от env-дефолта
 *     localhost:3000 и создавал лишний сетевой хоп с расходом бюджета
 *     запроса; прямой вызов сохраняет ту же семантику (те же колонки,
 *     тот же лимит 50 записей).
 *
 * Соответствует таблице: site_settings (миграция 0001).
 */
import { supabaseAdmin } from "@/lib/supabase/admin";

export const CRON_RUNS_SETTING_KEY = "cron_runs";
export const CRON_RUNS_MAX_LOGS = 50;

export interface CronRunRecord {
  workflow: string;
  status: "success" | "failed" | "running";
  timestamp: string;
  duration?: number;
  sent?: number;
  notified?: number;
  totalPoints?: number;
  errorMessage?: string;
}

interface SupabaseError {
  message: string;
}

/**
 * Загрузить последние записи cron из site_settings.
 * Ошибка БД / отсутствие строки / невалидный JSON → [] (best-effort читатель).
 */
export async function loadCronRuns(): Promise<CronRunRecord[]> {
  const { data, error } = await supabaseAdmin
    .from("site_settings")
    .select("value")
    .eq("key", CRON_RUNS_SETTING_KEY)
    .maybeSingle();

  if (error || !data) {
    return [];
  }

  try {
    const parsed = JSON.parse(data.value as string);
    if (Array.isArray(parsed)) {
      return parsed as CronRunRecord[];
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Записать прогон в журнал (read-modify-write с лимитом CRON_RUNS_MAX_LOGS).
 * Бросает при ошибке upsert — вызывающий код решает, критична ли она
 * (cron-роуты глотают best-effort, POST /api/cron/status отдаёт 500).
 */
export async function recordCronRun(
  run: Omit<CronRunRecord, "timestamp"> & { timestamp?: string }
): Promise<void> {
  const newRun: CronRunRecord = {
    ...run,
    timestamp: run.timestamp ?? new Date().toISOString(),
  };

  const runs = await loadCronRuns();
  runs.unshift(newRun);
  const trimmed = runs.slice(0, CRON_RUNS_MAX_LOGS);

  const { error } = await supabaseAdmin.from("site_settings").upsert(
    {
      key: CRON_RUNS_SETTING_KEY,
      value: JSON.stringify(trimmed),
      category: "cron",
      description: "Cron workflow execution logs (last 50)",
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" }
  );

  if (error) {
    console.error("[cron-runs] save error:", (error as SupabaseError).message);
    throw error;
  }
}
