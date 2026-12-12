/**
 * db.ts — compatibility shim (v2.0).
 *
 * Единое хранилище данных — PostgreSQL/Supabase.
 * Старые импорты `import { db } from '@/lib/db'` продолжают работать:
 * под капотом это тот же supabaseAdmin client.
 *
 * Новые v2.0 routes должны напрямую использовать:
 *   import { supabaseAdmin } from '@/lib/supabase/admin';
 *   await supabaseAdmin.from('profiles').select('*');
 */

// Реэкспортируем supabase admin client как `db`
// чтобы старые импорты `import { db } from '@/lib/db'` продолжали работать
export { supabaseAdmin as db } from "@/lib/supabase/admin";
export { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * getDb() — async helper для обратной совместимости со старым кодом,
 * который использовал `const db = await getDb()`.
 * Возвращает тот же supabaseAdmin client.
 *
 * Usage:
 *   import { getDb } from '@/lib/db';
 *   const supabase = await getDb();
 *   await supabase.from('orders').select('*');
 */
export async function getDb() {
  const { supabaseAdmin } = await import("@/lib/supabase/admin");
  return supabaseAdmin;
}
