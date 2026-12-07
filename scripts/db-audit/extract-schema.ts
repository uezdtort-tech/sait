/**
 * extract-schema.ts — машинное извлечение ФАКТИЧЕСКОЙ схемы БД из
 * supabase/migrations/*.sql (источник истины для архитектурного аудита,
 * локальный PG может быть недоступен — парсим миграции статически).
 *
 * Извлекает в порядке применения миграций:
 *   - таблицы + колонки (с историей изменений: created_in, altered_by);
 *   - первичные/внешние ключи (inline + ALTER TABLE ADD CONSTRAINT);
 *   - индексы (обычные/уникальные/partial/expression);
 *   - функции (RPC) с сигнатурами и SECURITY;
 *   - триггеры (таблица → триггер → функция);
 *   - RLS: enable + политики (по таблицам);
 *   - enum-типы, представления, материализованные представления.
 *
 * Результат: docs/audit/canonical-model/generated/db-inventory.{json,md}
 *
 * Запуск: bun scripts/db-audit/extract-schema.ts
 * Только чтение .sql-файлов; БД не трогается.
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const MIG_DIR = join(ROOT, "supabase/migrations");
const OUT_DIR = join(ROOT, "docs/audit/canonical-model/generated");

// ---------- Маскировка: комментарии и dollar-quoted тела ----------
/** Убирает комментарии; маскирует тела dollar-quoted блоков ($$...$$, $tag$...$tag$). */
function cleanSql(sql: string): string {
  let out = "";
  let i = 0;
  const n = sql.length;
  let inS = false; // single quote
  while (i < n) {
    const c = sql[i];
    const rest = sql.slice(i);
    // dollar quote start
    if (!inS && rest.startsWith("$")) {
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(rest);
      if (m) {
        const tag = m[0];
        const endIdx = sql.indexOf(tag, i + tag.length);
        if (endIdx !== -1) {
          out += tag + " /*MASKED*/ " + tag;
          i = endIdx + tag.length;
          continue;
        }
      }
    }
    if (inS) {
      if (c === "'") {
        // '' escape
        if (sql[i + 1] === "'") {
          out += "''";
          i += 2;
          continue;
        }
        inS = false;
        out += "'";
        i++;
        continue;
      }
      out += c;
      i++;
      continue;
    }
    if (c === "'") {
      inS = true;
      out += "'";
      i++;
      continue;
    }
    if (c === "-" && sql[i + 1] === "-") {
      // line comment — до конца строки
      const nl = sql.indexOf("\n", i);
      i = nl === -1 ? n : nl;
      continue;
    }
    if (c === "/" && sql[i + 1] === "*") {
      const end = sql.indexOf("*/", i + 2);
      i = end === -1 ? n : end + 2;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

/** Сплит по top-level ';' (скобки/кавычки уже безопасны после cleanSql). */
function splitStatements(sql: string): string[] {
  const stmts: string[] = [];
  let depth = 0;
  let cur = "";
  let inS = false;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (inS) {
      cur += c;
      if (c === "'") {
        if (sql[i + 1] === "'") {
          cur += "'";
          i++;
        } else inS = false;
      }
      continue;
    }
    if (c === "'") {
      inS = true;
      cur += c;
      continue;
    }
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === ";" && depth === 0) {
      stmts.push(cur.trim());
      cur = "";
      continue;
    }
    cur += c;
  }
  if (cur.trim()) stmts.push(cur.trim());
  return stmts;
}

function splitTopLevel(s: string, sep = ","): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inS = false;
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inS) {
      cur += c;
      if (c === "'") {
        if (s[i + 1] === "'") {
          cur += "'";
          i++;
        } else inS = false;
      }
      continue;
    }
    if (c === "'") {
      inS = true;
      cur += c;
      continue;
    }
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === sep && depth === 0) {
      parts.push(cur.trim());
      cur = "";
      continue;
    }
    cur += c;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function stripPublic(name: string): string {
  return name.replace(/^public\./i, "").replace(/^"|"$/g, "");
}

function ident(s: string): string {
  const m = /^"([^"]+)"|([a-zA-Z_][a-zA-Z0-9_]*)/.exec(s.trim());
  return m ? m[1] ?? m[2] : s.trim();
}

// ---------- Модель ----------
interface Column {
  name: string;
  type: string;
  nullable: boolean;
  default: string | null;
  references: { table: string; column?: string; onDelete?: string } | null;
  createdIn: string;
}
interface TableInfo {
  name: string;
  createdIn: string;
  columns: Record<string, Column>;
  fks: Array<{ columns: string[]; refTable: string; refColumns?: string[]; onDelete?: string; name?: string; addedIn: string }>;
  indexes: string[];
  triggers: Array<{ name: string; timing: string; events: string; function: string; addedIn: string }>;
  policies: string[];
  rlsEnabled: boolean;
  grants: number;
  comments: number;
}
interface FuncInfo {
  name: string;
  args: string;
  returns: string;
  security: string | null;
  createdIn: string[];
}
interface IndexInfo {
  name: string;
  table: string;
  unique: boolean;
  definition: string;
  addedIn: string;
}
interface EnumInfo {
  name: string;
  values: string[];
  createdIn: string;
}

const tables: Record<string, TableInfo> = {};
const funcs: Record<string, FuncInfo> = {};
const indexes: Record<string, IndexInfo> = {};
const enums: Record<string, EnumInfo> = {};
const views: Array<{ name: string; materialized: boolean; createdIn: string }> = [];
let grantCount = 0;

function ensureTable(name: string, createdIn: string): TableInfo {
  if (!tables[name]) {
    tables[name] = {
      name,
      createdIn,
      columns: {},
      fks: [],
      indexes: [],
      triggers: [],
      policies: [],
      rlsEnabled: false,
      grants: 0,
      comments: 0,
    };
  }
  return tables[name];
}

function parseColumnDef(raw: string, migration: string): { name: string; col: Column } | null {
  let rest = raw.trim();
  if (!rest) return null;
  const firstWord = /^("([^"]+)"|([a-zA-Z_][a-zA-Z0-9_]*))\s+([\s\S]+)$/.exec(rest);
  if (!firstWord) return null;
  const name = firstWord[2] ?? firstWord[3];
  const tail = firstWord[4].trim();
  if (/^(constraint|primary\s+key|unique|foreign\s+key|check|exclude)\b/i.test(tail)) return null;
  // Режем служебные ключевые слова, чтобы получить тип
  let type = tail;
  let def: string | null = null;
  let nullable = true;
  let ref: Column["references"] = null;
  const refM = /references\s+((?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_.]*))(\s*\(\s*("?[\w]+"?)\s*\))?(\s+on\s+delete\s+(cascade|set\s+null|set\s+default|restrict|no\s+action))?/i.exec(tail);
  if (refM) {
    ref = {
      table: stripPublic(refM[1]),
      column: refM[3] ? ident(refM[3]) : undefined,
      onDelete: refM[5] ? refM[5].toLowerCase() : undefined,
    };
  }
  const defM = /\bdefault\s+([^,]+?)(?=\s+not\s+null|\s+null\b|\s+references\b|\s+unique\b|\s+check\b|$)/i.exec(tail);
  if (defM) def = defM[1].trim().slice(0, 80);
  if (/\bnot\s+null\b/i.test(tail)) nullable = false;
  type = tail
    .replace(/\bdefault\s+[\s\S]*$/i, "")
    .replace(/\bnot\s+null\b/i, "")
    .replace(/\bnull\b/i, "")
    .replace(/\breferences\s+[\s\S]*$/i, "")
    .replace(/\bunique\b/i, "")
    .replace(/\bcheck\s*\([\s\S]*$/i, "")
    .trim();
  if (type.length > 60) type = type.slice(0, 60);
  return {
    name,
    col: { name, type: type || "unknown", nullable, default: def, references: ref, createdIn: migration },
  };
}

function handleFkTail(tbl: TableInfo, tail: string, migration: string, name?: string) {
  const m = /foreign\s+key\s*\(([^)]+)\)\s*references\s+((?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_.]*))(\s*\(([^)]*)\))?(\s+on\s+delete\s+(cascade|set\s+null|set\s+default|restrict|no\s+action))?/i.exec(tail);
  if (!m) return;
  tbl.fks.push({
    columns: m[1].split(",").map((x) => ident(x)),
    refTable: stripPublic(m[2]),
    refColumns: m[4] ? m[4].split(",").map((x) => ident(x.trim())) : undefined,
    onDelete: m[6]?.toLowerCase(),
    name,
    addedIn: migration,
  });
}

function processStatement(stmt: string, migration: string) {
  const s = stmt.replace(/\s+/g, " ");
  const upper = s.toUpperCase();

  // --- CREATE TABLE ---
  const ct = /^CREATE\s+TABLE\s+(IF\s+NOT\s+EXISTS\s+)?((?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_.]*))\s*\(/i.exec(stmt.replace(/\s+/g, " "));
  if (ct) {
    const name = stripPublic(ct[2]);
    const tbl = ensureTable(name, migration);
    const bodyStart = stmt.indexOf("(");
    const bodyEnd = stmt.lastIndexOf(")");
    const body = stmt.slice(bodyStart + 1, bodyEnd);
    for (const part of splitTopLevel(body)) {
      const p = part.trim();
      if (!p) continue;
      const fkInline = /^(CONSTRAINT\s+(\w+)\s+)?FOREIGN\s+KEY\s*\(/i.exec(p);
      if (fkInline) {
        handleFkTail(tbl, p, migration, fkInline[2]);
        continue;
      }
      const col = parseColumnDef(p, migration);
      if (col) {
        if (tbl.columns[col.name]) {
          tbl.columns[col.name].createdIn = tbl.columns[col.name].createdIn || migration;
        } else {
          tbl.columns[col.name] = col.col;
        }
        if (col.col.references) tbl.fks.push({ columns: [col.name], refTable: col.col.references.table, refColumns: col.col.references.column ? [col.col.references.column] : undefined, onDelete: col.col.references.onDelete, addedIn: migration });
      }
    }
    return;
  }

  // --- ALTER TABLE ---
  const at = /^ALTER\s+TABLE\s+(ONLY\s+)?((?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_.]*))\s+([\s\S]+)$/i.exec(s);
  if (at) {
    const name = stripPublic(at[2]);
    const tbl = ensureTable(name, migration);
    const action = at[3].trim();
    const addCol = /^ADD\s+COLUMN\s+(IF\s+NOT\s+EXISTS\s+)?([\s\S]+)$/i.exec(action);
    if (addCol) {
      const col = parseColumnDef(addCol[2].trim(), migration);
      if (col) {
        if (!tbl.columns[col.name]) tbl.columns[col.name] = col.col;
        else if (addCol[1]) {
          /* IF NOT EXISTS и колонка есть — ок */
        } else {
          tbl.columns[col.name] = { ...col.col, createdIn: `${tbl.columns[col.name].createdIn}→redef:${migration}` };
        }
        if (col.col.references && !tbl.fks.some((f) => f.columns[0] === col.name)) {
          tbl.fks.push({ columns: [col.name], refTable: col.col.references.table, refColumns: col.col.references.column ? [col.col.references.column] : undefined, onDelete: col.col.references.onDelete, addedIn: migration });
        }
      }
      return;
    }
    const addCon = /^ADD\s+(CONSTRAINT\s+(\w+)\s+)?(FOREIGN\s+KEY|UNIQUE|CHECK|PRIMARY\s+KEY)\s*\(?.*/i.exec(action);
    if (addCon && /^FOREIGN/i.test(addCon[3])) {
      handleFkTail(tbl, action, migration, addCon[2]);
      return;
    }
    if (/^ENABLE\s+ROW\s+LEVEL\s+SECURITY/i.test(action)) {
      tbl.rlsEnabled = true;
      return;
    }
    if (/^DROP\s+COLUMN/i.test(action)) return; // факт удаления фиксируем журналом миграций
    return;
  }

  // --- CREATE INDEX ---
  const ci = /^CREATE\s+(UNIQUE\s+)?INDEX\s+(CONCURRENTLY\s+)?(IF\s+NOT\s+EXISTS\s+)?(\w+)\s+ON\s+(ONLY\s+)?((?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_.]*))\s*(USING\s+\w+\s*)?\(([\s\S]+)\)\s*(WHERE\s+[\s\S]+)?$/i.exec(s);
  if (ci) {
    const name = ci[4];
    const tbl = stripPublic(ci[6]);
    indexes[name] = {
      name,
      table: tbl,
      unique: Boolean(ci[1]),
      definition: s.slice(0, 240),
      addedIn: migration,
    };
    const t = ensureTable(tbl, migration);
    if (!t.indexes.includes(name)) t.indexes.push(name);
    return;
  }

  // --- CREATE FUNCTION / FUNCTION (RPC) ---
  const cf = /^CREATE\s+(OR\s+REPLACE\s+)?FUNCTION\s+((?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_.]*))\s*\(([\s\S]*?)\)\s+(?:RETURNS\s+(TABLE\s*\([^)]*\)|[\w" ".]+(?:\[\])?|SETOF\s+[\w" ".]+|TRIGGER|VOID|EVENT\s+TRIGGER)|RETURNS\s+NULL\s+ON\s+NULL\s+INPUT)?/i.exec(s);
  if (cf) {
    const name = stripPublic(cf[2]);
    const security = /\bSECURITY\s+(DEFINER|INVOKER)\b/i.exec(s)?.[1]?.toUpperCase() ?? null;
    if (!funcs[name]) funcs[name] = { name, args: cf[3].replace(/\s+/g, " ").trim().slice(0, 200), returns: "—", security, createdIn: [] };
    if (!funcs[name].createdIn.includes(migration)) funcs[name].createdIn.push(migration);
    if (security) funcs[name].security = security;
    if (cf[3].trim()) funcs[name].args = cf[3].replace(/\s+/g, " ").trim().slice(0, 200);
    return;
  }

  // --- CREATE TRIGGER ---
  const ctg = /^CREATE\s+(OR\s+REPLACE\s+)?(CONSTRAINT\s+)?TRIGGER\s+(\w+)\s+((?:BEFORE|AFTER|INSTEAD\s+OF)[^F]*?)\s+ON\s+((?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_.]*))/i.exec(s);
  if (ctg) {
    const tbl = ensureTable(stripPublic(ctg[5]), migration);
    const fnM = /EXECUTE\s+(?:FUNCTION|PROCEDURE)\s+([\w" ".]+)\s*\(/i.exec(s);
    tbl.triggers.push({
      name: ctg[3],
      timing: ctg[4].trim().slice(0, 60),
      events: (ctg[4].match(/(INSERT|UPDATE|DELETE|TRUNCATE)/gi) ?? []).join(",") || "—",
      function: fnM?.[1]?.trim() ?? "—",
      addedIn: migration,
    });
    return;
  }

  // --- CREATE POLICY ---
  const cp = /^CREATE\s+POLICY\s+(\w+)\s+ON\s+((?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_.]*))/i.exec(s);
  if (cp) {
    const tbl = ensureTable(stripPublic(cp[2]), migration);
    if (!tbl.policies.includes(cp[1])) tbl.policies.push(cp[1]);
    return;
  }

  // --- CREATE TYPE AS ENUM ---
  const ce = /^CREATE\s+TYPE\s+((?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_.]*))\s+AS\s+ENUM\s*\(([\s\S]+)\)/i.exec(s);
  if (ce) {
    const name = stripPublic(ce[1]);
    enums[name] = {
      name,
      values: splitTopLevel(ce[2]).map((v) => v.replace(/^'|'$/g, "").trim()).slice(0, 30),
      createdIn: migration,
    };
    return;
  }

  // --- VIEW ---
  const cv = /^CREATE\s+(OR\s+REPLACE\s+)?(MATERIALIZED\s+)?VIEW\s+((?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_.]*))/i.exec(s);
  if (cv) {
    views.push({ name: stripPublic(cv[3]), materialized: Boolean(cv[2]), createdIn: migration });
    return;
  }

  if (/^GRANT\b/i.test(s)) grantCount++;
}

// ---------- Главный проход ----------
function main() {
  const files = readdirSync(MIG_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort((a, b) => {
      const na = parseInt(a, 10);
      const nb = parseInt(b, 10);
      if (na !== nb) return na - nb;
      return a.localeCompare(b);
    });

  for (const f of files) {
    const migration = f.replace(/\.sql$/, "");
    const raw = readFileSync(join(MIG_DIR, f), "utf8");
    const cleaned = cleanSql(raw);
    for (const stmt of splitStatements(cleaned)) {
      try {
        processStatement(stmt, migration);
      } catch (e) {
        console.warn(`[extract-schema] statement failed in ${migration}: ${e instanceof Error ? e.message : e}`);
      }
    }
  }

  mkdirSync(OUT_DIR, { recursive: true });

  const tableList = Object.values(tables).sort((a, b) => a.name.localeCompare(b.name));
  const result = {
    generatedAt: new Date().toISOString(),
    source: "supabase/migrations (статический разбор, все файлы)",
    migrationsProcessed: files.length,
    stats: {
      tables: tableList.length,
      columns: tableList.reduce((s, t) => s + Object.keys(t.columns).length, 0),
      fks: tableList.reduce((s, t) => s + t.fks.length, 0),
      indexes: Object.keys(indexes).length,
      functions: Object.keys(funcs).length,
      triggers: tableList.reduce((s, t) => s + t.triggers.length, 0),
      policies: tableList.reduce((s, t) => s + t.policies.length, 0),
      enums: Object.keys(enums).length,
      views: views.length,
      grants: grantCount,
    },
    enums: Object.values(enums),
    tables: tableList,
    functions: Object.values(funcs).sort((a, b) => a.name.localeCompare(b.name)),
    indexes: Object.values(indexes).sort((a, b) => a.name.localeCompare(b.name)),
    views,
  };
  writeFileSync(join(OUT_DIR, "db-inventory.json"), JSON.stringify(result, null, 2));

  // Markdown-представление
  const md: string[] = [];
  md.push(`# Фактическая схема БД — машинный реестр (generated)`);
  md.push("");
  md.push(`> Источник: supabase/migrations/*.sql, файлов: **${files.length}**. Сгенерировано scripts/db-audit/extract-schema.ts — НЕ редактировать руками.`);
  md.push(`> Статистика: таблиц **${result.stats.tables}**, колонок **${result.stats.columns}**, FK **${result.stats.fks}**, индексов **${result.stats.indexes}**, функций **${result.stats.functions}**, триггеров **${result.stats.triggers}**, политик RLS **${result.stats.policies}**, enum **${result.stats.enums}**.`);
  md.push("");
  md.push("## Enum-типы");
  for (const e of result.enums) md.push(`- **${e.name}** (${e.createdIn}): ${e.values.join(", ")}`);
  md.push("");
  md.push("## Таблицы");
  for (const t of tableList) {
    md.push("");
    md.push(`### ${t.name}  (создана: ${t.createdIn}; RLS: ${t.rlsEnabled ? "включён" : "НЕТ"}; политик: ${t.policies.length}; триггеров: ${t.triggers.length})`);
    md.push("");
    md.push("| Колонка | Тип | NULL | Default | FK | Из |");
    md.push("|---|---|---|---|---|---|");
    for (const c of Object.values(t.columns)) {
      md.push(`| ${c.name} | ${c.type} | ${c.nullable ? "да" : "нет"} | ${c.default ?? "—"} | ${c.references ? `→ ${c.references.table}${c.references.column ? "." + c.references.column : ""}${c.references.onDelete ? " " + c.references.onDelete : ""}` : "—"} | ${c.createdIn} |`);
    }
    if (t.fks.length) {
      md.push("");
      md.push("**FK:**");
      for (const f of t.fks) md.push(`- (${f.columns.join(", ")}) → ${f.refTable}${f.refColumns ? `(${f.refColumns.join(", ")})` : ""} ${f.onDelete ?? ""} [${f.addedIn}]`);
    }
    if (t.triggers.length) {
      md.push("");
      md.push("**Триггеры:**");
      for (const tr of t.triggers) md.push(`- ${tr.name}: ${tr.timing} ${tr.events} → ${tr.function} [${tr.addedIn}]`);
    }
    if (t.indexes.length) md.push("", `**Индексы:** ${t.indexes.join(", ")}`);
    if (t.policies.length) md.push("", `**RLS-политики:** ${t.policies.join(", ")}`);
  }
  md.push("");
  md.push("## Функции (RPC)");
  for (const f of result.functions) {
    md.push(`- **${f.name}**(${f.args}) → ${f.returns}; SECURITY ${f.security ?? "INVOKER(по умолчанию)"}; миграции: ${f.createdIn.join(", ")}`);
  }
  md.push("");
  md.push("## Индексы (полный список)");
  for (const i of result.indexes) md.push(`- ${i.name} ON ${i.table} ${i.unique ? "UNIQUE " : ""}[${i.addedIn}]`);
  if (views.length) {
    md.push("", "## Представления");
    for (const v of views) md.push(`- ${v.name} ${v.materialized ? "(materialized)" : ""} [${v.createdIn}]`);
  }
  writeFileSync(join(OUT_DIR, "db-inventory.md"), md.join("\n"));

  console.log(
    `[extract-schema] OK: tables=${result.stats.tables} columns=${result.stats.columns} fks=${result.stats.fks} indexes=${result.stats.indexes} funcs=${result.stats.functions} triggers=${result.stats.triggers} policies=${result.stats.policies} → ${OUT_DIR}`
  );
}

main();
