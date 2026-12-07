/**
 * extract-access.ts — реестр ФАКТИЧЕСКИХ обращений приложения к БД:
 * кто читает / создаёт / изменяет / удаляет каждую таблицу и вызывает RPC.
 *
 * Источники сканирования (src/**, без тестов):
 *   1. supabase-js цепочки: .from("table") + .select/.insert/.update/.delete/.upsert
 *   2. RPC: .rpc("fn")
 *   3. Сырой SQL: pool.query(`...`) / pool.query("...") — INSERT INTO / UPDATE /
 *      DELETE FROM / FROM / JOIN
 *
 * Разметка поверхности: путь файла (api/<area>, lib/<area>, components/...),
 * серверный контекст: импортирует supabase/admin | postgrest/pool → server,
 * supabaseBrowser / hooks → browser.
 *
 * Результат: docs/audit/canonical-model/generated/app-access-registry.{json,md}
 * Запуск: bun scripts/db-audit/extract-access.ts — только чтение исходников.
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const SRC = join(ROOT, "src");
const OUT_DIR = join(ROOT, "docs/audit/canonical-model/generated");

// ---------- Сбор файлов ----------
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.(test|spec)\./.test(name) && !name.endsWith(".d.ts")) {
      out.push(p);
    }
  }
  return out;
}

interface Ref {
  file: string;
  line: number;
  ops: string[]; // select/insert/update/delete/upsert/rpc/sql-read/sql-write
  context: string; // surface: api/orders и т.п.
  side: "server" | "browser" | "unknown";
}

const KNOWN_TABLES = new Set<string>();
try {
  const inv = JSON.parse(readFileSync(join(OUT_DIR, "db-inventory.json"), "utf8"));
  for (const t of inv.tables) KNOWN_TABLES.add(t.name);
} catch {
  // inventory ещё не сгенерирован — принимаем все имена
}

function surfaceOf(relPath: string): string {
  const parts = relPath.split("/");
  // src/app/api/orders/[id]/cancel/route.ts → api/orders
  if (parts[0] === "app" && parts[1] === "api") {
    const a = parts[2] ?? "root";
    if (a === "admin" && parts[3]) return `api/admin/${parts[3]}`;
    if (a === "cron") return "api/cron";
    return `api/${a}`;
  }
  if (parts[0] === "lib") {
    if (parts[1] === "supabase") return "lib/supabase";
    if (parts[1] === "ops") return "lib/ops";
    return `lib/${parts[1]}`;
  }
  if (parts[0] === "components") return `components/${parts[1] ?? "root"}`;
  if (parts[0] === "hooks") return "hooks";
  return parts.slice(0, 2).join("/");
}

// ---------- Сканирование ----------
const files = walk(SRC);
const byTable: Record<string, Record<string, Ref>> = {}; // table → key(file:line) → ref
const byRpc: Record<string, Record<string, Ref>> = {}; // fn → key → ref

function addRef(map: Record<string, Record<string, Ref>>, key: string, ref: Ref) {
  if (!map[key]) map[key] = {};
  const k = `${ref.file}:${ref.line}:${ref.ops.sort().join("+")}`;
  if (!map[key][k]) map[key][k] = ref;
}

const OPS_RE = /\.(insert|update|delete|upsert)\s*\(/g;

function scanSupabaseChains(content: string, rel: string, side: Ref["side"]) {
  const re = /\.from\(\s*(?:"([\w.]+)"|'([\w.]+)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) {
    // Storage API (.storage.from("bucket")) — не таблица БД
    const before = content.slice(Math.max(0, m.index - 30), m.index);
    if (/\.storage\s*$/.test(before)) continue;
    const table = m[1] ?? m[2];
    const line = content.slice(0, m.index).split("\n").length;
    // Хвост цепочки: до следующей `.from(` или конца разумного окна
    const nextFrom = content.indexOf(".from(", m.index + 6);
    const window = content.slice(m.index, nextFrom === -1 ? m.index + 1200 : nextFrom);
    const ops = new Set<string>();
    let om: RegExpExecArray | null;
    OPS_RE.lastIndex = 0;
    while ((om = OPS_RE.exec(window))) ops.add(om[1].toLowerCase());
    if (/\.\s*select\s*\(/.test(window)) ops.add("select");
    if (/\.\s*maybeSingle\s*\(|\.\s*single\s*\(/.test(window)) ops.add("single");
    if (ops.size === 0) ops.add("select");
    addRef(
      byTable,
      table,
      { file: rel, line, ops: [...ops], context: surfaceOf(rel), side }
    );
  }
}

function scanRpc(content: string, rel: string, side: Ref["side"]) {
  const re = /\.rpc\s*(?:<[^>]*>)?\(\s*(?:"([\w.]+)"|'([\w.]+)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) {
    const fn = m[1] ?? m[2];
    const line = content.slice(0, m.index).split("\n").length;
    addRef(byRpc, fn, { file: rel, line, ops: ["rpc"], context: surfaceOf(rel), side });
  }
}

/** Извлечение SQL-строк из pool.query(`...`) / pool.query("...") */
function scanPoolQuery(content: string, rel: string, side: Ref["side"]) {
  const re = /pool\s*\.\s*query\s*(?:<[^>]*>)?\(\s*(`[\s\S]*?`|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) {
    const sql = m[1].slice(1, -1)
      .replace(/\$\{[\s\S]*?\}/g, " ") // подстановки шаблона
      .replace(/--[^\n]*/g, " ")
      .replace(/\/\*[\s\S]*?\*\//g, " ");
    const line = content.slice(0, m.index).split("\n").length;
    const tables = new Set<string>();
    const iu = /\binsert\s+into\s+((?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_.]*))/gi;
    const up = /\bupdate\s+((?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_.]*))\b/gi;
    const dl = /\bdelete\s+from\s+((?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_.]*))/gi;
    const fm = /\bfrom\s+((?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_.]*))/gi;
    const jn = /\bjoin\s+((?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_.]*))/gi;
    let x: RegExpExecArray | null;
    const grab = (r: RegExp, kind: string) => {
      while ((x = r.exec(sql))) {
        let t = x[1].replace(/^"|"$/g, "").replace(/^public\./i, "");
        if (/^pg_|^information_schema|^jsonb|^int|^text|^uuid/i.test(t)) continue;
        // Ключевые слова SQL и вызовы функций (FROM func(...), FROM LATERAL ...) — не таблицы
        const after = sql.slice(x.index + x[0].length, x.index + x[0].length + 2);
        if (/^[A-Z_]+$/.test(t) || after.startsWith("(")) continue;
        if (!t) continue;
        tables.add(t);
        addRef(byTable, t, { file: rel, line, ops: [kind], context: surfaceOf(rel), side });
      }
    };
    grab(iu, "sql-insert");
    grab(up, "sql-update");
    grab(dl, "sql-delete");
    grab(fm, "sql-select");
    grab(jn, "sql-select");
    void tables;
  }
}

for (const f of files) {
  const rel = relative(join(ROOT, "src"), f);
  const content = readFileSync(f, "utf8");
  const side: Ref["side"] =
    /from\s+["']@\/lib\/supabase\/admin["']|from\s+["']@\/lib\/postgrest\/pool["']/.test(content)
      ? "server"
      : /supabaseBrowser|@\/lib\/supabase\/client|from\s+["']@supabase\/ssr["']/.test(content)
        ? "browser"
        : "unknown";
  scanSupabaseChains(content, rel, side);
  scanRpc(content, rel, side);
  scanPoolQuery(content, rel, side);
}

// ---------- Вывод ----------
mkdirSync(OUT_DIR, { recursive: true });

function summarize(map: Record<string, Record<string, Ref>>) {
  const out: Record<
    string,
    {
      totalRefs: number;
      files: number;
      ops: Record<string, number>;
      serverRefs: number;
      browserRefs: number;
      surfaces: Record<string, number>;
      refs: Array<{ file: string; line: number; ops: string[]; context: string; side: string }>;
    }
  > = {};
  for (const [key, refs] of Object.entries(map)) {
    const list = Object.values(refs);
    const ops: Record<string, number> = {};
    const surfaces: Record<string, number> = {};
    let server = 0;
    let browser = 0;
    for (const r of list) {
      for (const o of r.ops) ops[o] = (ops[o] ?? 0) + 1;
      surfaces[r.context] = (surfaces[r.context] ?? 0) + 1;
      if (r.side === "server") server++;
      if (r.side === "browser") browser++;
    }
    out[key] = {
      totalRefs: list.length,
      files: new Set(list.map((r) => r.file)).size,
      ops,
      serverRefs: server,
      browserRefs: browser,
      surfaces,
      refs: list
        .map((r) => ({ file: r.file, line: r.line, ops: r.ops, context: r.context, side: r.side }))
        .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line),
    };
  }
  return out;
}

const tablesSummary = summarize(byTable);
const rpcSummary = summarize(byRpc);
// помечаем таблицы, отсутствующие в инвентаре (возможные опечатки/представления)
const unknownTables = Object.keys(tablesSummary)
  .filter((t) => KNOWN_TABLES.size > 0 && !KNOWN_TABLES.has(t))
  .sort();

const result = {
  generatedAt: new Date().toISOString(),
  source: "src/** (статический скан, без тестов)",
  filesScanned: files.length,
  stats: {
    tablesTouched: Object.keys(tablesSummary).length,
    rpcCalled: Object.keys(rpcSummary).length,
    unknownTables,
  },
  tables: tablesSummary,
  rpc: rpcSummary,
};
writeFileSync(join(OUT_DIR, "app-access-registry.json"), JSON.stringify(result, null, 2));

// ---------- Markdown ----------
const md: string[] = [];
md.push("# Реестр обращений приложения к БД (generated)");
md.push("");
md.push(`> Источник: src/**, файлов просканировано: **${files.length}**. Сгенерировано scripts/db-audit/extract-access.ts — НЕ редактировать руками.`);
md.push(`> Затронуто таблиц: **${result.stats.tablesTouched}**, RPC вызывается: **${result.stats.rpcCalled}**.`);
if (unknownTables.length) {
  md.push("");
  md.push(`> ⚠ Обращения к именам, ОТСУТСТВУЮЩИМ в инвентаре схемы (опечатки/legacy/представления): **${unknownTables.join(", ")}**`);
}
const opLabel = (ops: Record<string, number>) =>
  ["select", "insert", "update", "delete", "upsert", "single", "sql-select", "sql-insert", "sql-update", "sql-delete"]
    .filter((k) => ops[k])
    .map((k) => `${k}×${ops[k]}`)
    .join(", ") || "—";

md.push("", "## Сводка по таблицам (агрегировано)", "",
  "| Таблица | Ссылок | Файлов | Операции | Server/Browser | Ключевые поверхности |",
  "|---|---|---|---|---|---|");
for (const [t, s] of Object.entries(tablesSummary).sort((a, b) => b[1].totalRefs - a[1].totalRefs)) {
  const top = Object.entries(s.surfaces).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k}(${v})`).join(", ");
  md.push(`| ${t} | ${s.totalRefs} | ${s.files} | ${opLabel(s.ops)} | ${s.serverRefs}/${s.browserRefs} | ${top} |`);
}
md.push("", "## Сводка по RPC", "",
  "| Функция | Вызовов | Файлов | Поверхности |", "|---|---|---|---|");
for (const [f, s] of Object.entries(rpcSummary).sort((a, b) => b[1].totalRefs - a[1].totalRefs)) {
  const top = Object.entries(s.surfaces).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k}(${v})`).join(", ");
  md.push(`| ${f} | ${s.totalRefs} | ${s.files} | ${top} |`);
}
md.push("", "## Детально: таблицы (все точки доступа)", "");
for (const [t, s] of Object.entries(tablesSummary).sort((a, b) => a[0].localeCompare(b[0]))) {
  md.push("", `### ${t} — ${s.totalRefs} ссылок в ${s.files} файлах`);
  for (const r of s.refs) md.push(`- \`${r.file}:${r.line}\` — ${r.ops.sort().join("+")} [${r.context}, ${r.side}]`);
}
md.push("", "## Детально: RPC (все точки вызова)", "");
for (const [f, s] of Object.entries(rpcSummary).sort((a, b) => a[0].localeCompare(b[0]))) {
  md.push("", `### RPC ${f} — ${s.totalRefs} вызовов в ${s.files} файлах`);
  for (const r of s.refs) md.push(`- \`${r.file}:${r.line}\` [${r.context}, ${r.side}]`);
}
writeFileSync(join(OUT_DIR, "app-access-registry.md"), md.join("\n"));

console.log(
  `[extract-access] OK: files=${files.length} tablesTouched=${result.stats.tablesTouched} rpc=${result.stats.rpcCalled} unknownTables=${unknownTables.length} → ${OUT_DIR}`
);
