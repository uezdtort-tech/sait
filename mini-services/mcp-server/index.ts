/**
 * conditera-local-mcp — локальный MCP-сервер (JSON-RPC 2.0 over HTTP) для CONDITERA.
 *
 * Работает ТОЛЬКО с локальным Supabase-стеком:
 *   - embedded PostgreSQL (DATABASE_URL → 127.0.0.1:54329/conditera)
 *   - локальные файлы миграций supabase/migrations/*.sql (REPO_ROOT)
 *
 * Гарантии:
 *   - НОЛЬ обращений в облако supabase.com (никаких Management API);
 *   - НОЛЬ PAT / SUPABASE_ACCESS_TOKEN;
 *   - единственный сетевой запрос наружу — app_health на localhost (127.0.0.1:3000);
 *   - все инструменты только для чтения; run_select_sql исполняется в транзакции READ ONLY.
 */

import { Pool, type PoolClient } from "pg";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/* ------------------------------------------------------------------ */
/* Конфигурация                                                        */
/* ------------------------------------------------------------------ */

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.error(
    "[mcp] FATAL: DATABASE_URL is not set.\n" +
      "[mcp] This server talks ONLY to the local embedded Postgres stack " +
      "(expected: postgresql://...@127.0.0.1:54329/conditera).\n" +
      "[mcp] Start it with DATABASE_URL sourced from /home/z/my-project/.env, e.g.:\n" +
      "[mcp]   cd mini-services/mcp-server && set -a && source ../../.env && set +a && bun run start\n" +
      "[mcp] There is NO cloud fallback by design.",
  );
  process.exit(1);
}

const PORT = Number.parseInt(process.env.MCP_PORT || "3111", 10);
const HOST = process.env.MCP_HOST || "127.0.0.1";
// Корень репозитория: по умолчанию ../../ от каталога сервиса (mini-services/mcp-server → корень).
const REPO_ROOT = process.env.REPO_ROOT || join(import.meta.dir, "..", "..");
const MIGRATIONS_DIR = join(REPO_ROOT, "supabase", "migrations");

// Единственный разрешённый HTTP-запрос: health-эндпоинт приложения на localhost.
const DEFAULT_APP_HEALTH_URL = "http://127.0.0.1:3000/api/health/live";
const APP_HEALTH_URL = (() => {
  const override = process.env.APP_HEALTH_URL;
  if (override && /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?\//.test(override)) {
    return override;
  }
  if (override) {
    console.warn(
      `[mcp] APP_HEALTH_URL="${override}" is not a localhost URL — ignored (this server never talks to non-local hosts).`,
    );
  }
  return DEFAULT_APP_HEALTH_URL;
})();

const MAX_ROWS = 200;
const MAX_PAYLOAD_BYTES = 50 * 1024;

/* ------------------------------------------------------------------ */
/* pg-пул                                                              */
/* ------------------------------------------------------------------ */

const pool = new Pool({
  connectionString: DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

/** Выполнить fn внутри транзакции READ ONLY (гарантированно без записи). */
async function withReadOnlyTxn<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN TRANSACTION READ ONLY");
    let result: T;
    try {
      result = await fn(client);
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    }
    await client.query("ROLLBACK").catch(() => {});
    return result;
  } finally {
    client.release();
  }
}

/** Понятное сообщение для типовых ошибок Postgres. */
function dbErrorMessage(e: unknown): string {
  const err = e as { message?: string; code?: string };
  if (err?.code === "42P01") {
    return err.message || "relation does not exist (42P01)";
  }
  return err?.message || String(e);
}

/* ------------------------------------------------------------------ */
/* Валидация                                                           */
/* ------------------------------------------------------------------ */

const IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
// Запрещённые слова для SQL (защита-в-глубину поверх READ ONLY-транзакции).
const FORBIDDEN_SQL_WORDS_RE =
  /\b(insert|update|delete|drop|alter|create|grant|truncate)\b/i;
// WHERE-выражение: ограниченный алфавит + запрет multi-statement/комментариев.
const WHERE_CHARSET_RE = /^[a-zA-Z0-9_()\s.,'=<>=!+\-*/%]+$/;

/** 'profiles' → {schema:'public', table:'profiles'}; 'storage.objects' → оба имени. */
function parseQualifiedName(name: string): { schema: string; table: string } | null {
  const parts = name.split(".");
  if (parts.length === 1) {
    return IDENT_RE.test(parts[0]) ? { schema: "public", table: parts[0] } : null;
  }
  if (parts.length === 2) {
    return IDENT_RE.test(parts[0]) && IDENT_RE.test(parts[1])
      ? { schema: parts[0], table: parts[1] }
      : null;
  }
  return null;
}

function quoteIdent(part: string): string {
  return `"${part.replace(/"/g, '""')}"`;
}

/** Проверка существования таблицы/представления по information_schema (защита от инъекции). */
async function assertTableExists(schema: string, table: string): Promise<void> {
  const { rows } = await pool.query(
    `SELECT 1 FROM information_schema.tables
     WHERE table_schema = $1 AND table_name = $2
       AND table_type IN ('BASE TABLE', 'VIEW')`,
    [schema, table],
  );
  if (rows.length === 0) {
    throw new Error(
      `Table "${schema}"."${table}" not found in information_schema (checked schema-qualified name). ` +
        `Use e.g. 'profiles' or 'storage.objects'.`,
    );
  }
}

function validateWhere(where: string): string {
  const w = where.trim();
  if (w.length === 0) throw new Error("Argument 'where' must be a non-empty SQL boolean expression.");
  if (w.includes(";")) throw new Error("Argument 'where' must not contain ';' (single expression only).");
  if (w.includes("--") || w.includes("/*")) throw new Error("Argument 'where' must not contain SQL comments.");
  if (!WHERE_CHARSET_RE.test(w))
    throw new Error(
      "Argument 'where' contains characters outside the allowed set " +
        "(letters, digits, _, spaces, ( ) . , ' = < > ! + - * / %).",
    );
  if (FORBIDDEN_SQL_WORDS_RE.test(w))
    throw new Error(
      "Argument 'where' contains a forbidden SQL keyword (insert/update/delete/drop/alter/create/grant/truncate).",
    );
  return w;
}

/* ------------------------------------------------------------------ */
/* Формирование ответов tools/call                                     */
/* ------------------------------------------------------------------ */

type ToolResult = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

function ok(payload: unknown): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] };
}

function fail(message: string): ToolResult {
  return {
    content: [{ type: "text", text: `Error: ${message}` }],
    isError: true,
  };
}

/** Ужать payload до 50KB, сокращая массив строк rowKey. */
function fitPayload(payload: Record<string, unknown>, rowKey: string): string {
  let text = JSON.stringify(payload, null, 2);
  const rows = payload[rowKey] as unknown[] | undefined;
  if (!Array.isArray(rows)) return text;
  while (Buffer.byteLength(text, "utf8") > MAX_PAYLOAD_BYTES && rows.length > 0) {
    rows.pop();
    payload.payloadTruncated = true;
    text = JSON.stringify(payload, null, 2);
  }
  return text;
}

/** Прочитать значение ключа из env-файла репозитория (значения наружу не отдаются). */
function envFileHasKey(key: string): boolean {
  for (const name of [".env.local", ".env"]) {
    const path = join(REPO_ROOT, name);
    try {
      if (!statSync(path).isFile()) continue;
    } catch {
      continue;
    }
    let content: string;
    try {
      content = readFileSync(path, "utf8");
    } catch {
      continue;
    }
    for (const line of content.split("\n")) {
      const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
      if (m && m[1] === key) {
        const raw = line.slice(line.indexOf("=") + 1).trim();
        const unquoted = raw.replace(/^(['"])(.*)\1$/, "$2").trim();
        if (unquoted.length > 0) return true;
      }
    }
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Инструменты (все read-only, локальные)                              */
/* ------------------------------------------------------------------ */

async function toolDbStatus(): Promise<ToolResult> {
  const { rows } = await withReadOnlyTxn((c) =>
    c.query(
      `SELECT version()                AS version,
              current_database()       AS current_database,
              current_user             AS current_user,
              pg_postmaster_start_time() AS postmaster_start_time`,
    ),
  );
  return ok(rows[0]);
}

async function toolListPublicTables(): Promise<ToolResult> {
  const { rows } = await withReadOnlyTxn((c) =>
    c.query(
      `SELECT t.table_name,
              COALESCE(c.reltuples, 0)::bigint   AS approx_rows,
              pg_total_relation_size(
                quote_ident(t.table_schema) || '.' || quote_ident(t.table_name)
              )                                  AS total_size_bytes,
              (
                SELECT count(*)::int
                FROM information_schema.columns col
                WHERE col.table_schema = t.table_schema
                  AND col.table_name  = t.table_name
              )                                  AS columns_count
       FROM information_schema.tables t
       LEFT JOIN pg_class c
              ON c.oid = to_regclass(quote_ident(t.table_schema) || '.' || quote_ident(t.table_name))
       WHERE t.table_schema = 'public'
         AND t.table_type = 'BASE TABLE'
       ORDER BY t.table_name`,
    ),
  );
  return ok({ tables: rows, count: rows.length });
}

async function toolDescribeTable(args: Record<string, unknown>): Promise<ToolResult> {
  const tableArg = args.table;
  if (typeof tableArg !== "string" || tableArg.trim().length === 0) {
    return fail("Argument 'table' (string) is required, e.g. 'profiles' or 'public.profiles'.");
  }
  const parsed = parseQualifiedName(tableArg.trim());
  if (!parsed) {
    return fail(
      `Invalid table name '${tableArg}': expected 'table' or 'schema.table' with identifier characters only.`,
    );
  }
  const { schema, table } = parsed;
  await assertTableExists(schema, table);

  const cols = await withReadOnlyTxn(async (c) => {
    const columns = await c.query(
      `SELECT column_name, data_type, udt_name, is_nullable, column_default,
              character_maximum_length, numeric_precision, numeric_scale, ordinal_position
       FROM information_schema.columns
       WHERE table_schema = $1 AND table_name = $2
       ORDER BY ordinal_position`,
      [schema, table],
    );
    const pk = await c.query(
      `SELECT DISTINCT kcu.column_name
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
            ON tc.constraint_name = kcu.constraint_name
           AND tc.table_schema   = kcu.table_schema
       WHERE tc.table_schema = $1
         AND tc.table_name   = $2
         AND tc.constraint_type = 'PRIMARY KEY'`,
      [schema, table],
    );
    const fk = await c.query(
      `SELECT tc.constraint_name,
              kcu.column_name,
              ccu.table_schema  AS foreign_schema,
              ccu.table_name    AS foreign_table,
              ccu.column_name   AS foreign_column
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
            ON tc.constraint_name = kcu.constraint_name
           AND tc.table_schema   = kcu.table_schema
       JOIN information_schema.constraint_column_usage ccu
            ON ccu.constraint_name = tc.constraint_name
           AND ccu.table_schema   = tc.table_schema
       WHERE tc.table_schema = $1
         AND tc.table_name   = $2
         AND tc.constraint_type = 'FOREIGN KEY'
       ORDER BY tc.constraint_name, kcu.column_name`,
      [schema, table],
    );
    return { columns: columns.rows, primary_key: pk.rows.map((r) => r.column_name), foreign_keys: fk.rows };
  });

  return ok({
    schema,
    table,
    columns: cols.columns,
    columns_count: cols.columns.length,
    primary_key: cols.primary_key,
    foreign_keys: cols.foreign_keys,
  });
}

async function toolRunSelectSql(args: Record<string, unknown>): Promise<ToolResult> {
  const sqlArg = args.sql;
  if (typeof sqlArg !== "string" || sqlArg.trim().length === 0) {
    return fail("Argument 'sql' (string) is required — a single SELECT/WITH statement.");
  }
  let sql = sqlArg.trim().replace(/;+\s*$/, "").trim();
  if (sql.length === 0) {
    return fail("Argument 'sql' is empty after trimming.");
  }
  if (!/^(select|with)\b/i.test(sql)) {
    return fail("Only SELECT or WITH statements are allowed (read-only tool).");
  }
  if (sql.includes(";")) {
    return fail("Multiple SQL statements are not allowed (';' found).");
  }
  const forbidden = sql.match(FORBIDDEN_SQL_WORDS_RE);
  if (forbidden) {
    return fail(
      `SQL contains forbidden keyword "${forbidden[1].toLowerCase()}" — this tool is SELECT-only ` +
        `(runs in a READ ONLY transaction).`,
    );
  }

  const hasExplicitLimit = /\blimit\s/i.test(sql);
  const effectiveSql = hasExplicitLimit ? sql : `SELECT * FROM (${sql}) AS q LIMIT ${MAX_ROWS}`;

  const { rows, fields } = await withReadOnlyTxn((c) => c.query(effectiveSql));
  const totalRows = rows.length;
  const sliced = rows.slice(0, MAX_ROWS);
  const columns = fields.map((f) => f.name);

  const payload: Record<string, unknown> = {
    rowCount: totalRows,
    returnedRows: sliced.length,
    rowsTruncated: sliced.length < totalRows,
    limitAppliedByServer: !hasExplicitLimit,
    columns,
    rows: sliced,
  };
  return ok(JSON.parse(fitPayload(payload, "rows")));
}

async function toolCountRows(args: Record<string, unknown>): Promise<ToolResult> {
  const tableArg = args.table;
  if (typeof tableArg !== "string" || tableArg.trim().length === 0) {
    return fail("Argument 'table' (string) is required, e.g. 'profiles' or 'public.profiles'.");
  }
  const parsed = parseQualifiedName(tableArg.trim());
  if (!parsed) {
    return fail(
      `Invalid table name '${tableArg}': expected 'table' or 'schema.table' with identifier characters only.`,
    );
  }
  const { schema, table } = parsed;
  await assertTableExists(schema, table);

  let whereExpr: string | null = null;
  if (args.where !== undefined && args.where !== null && args.where !== "") {
    if (typeof args.where !== "string") return fail("Argument 'where' must be a string (SQL boolean expression).");
    whereExpr = validateWhere(args.where);
  }
  const whereClause = whereExpr ? ` WHERE ${whereExpr}` : "";

  const { rows } = await withReadOnlyTxn((c) =>
    c.query(`SELECT count(*)::bigint AS count FROM ${quoteIdent(schema)}.${quoteIdent(table)}${whereClause}`),
  );
  return ok({ schema, table, where: whereExpr, count: rows[0].count });
}

async function toolListMigrations(): Promise<ToolResult> {
  let rows: { filename: string; applied_at: unknown }[];
  try {
    const res = await withReadOnlyTxn((c) =>
      c.query(`SELECT filename, applied_at FROM public.schema_migrations ORDER BY 1`),
    );
    rows = res.rows;
  } catch (e) {
    const err = e as { code?: string };
    if (err?.code === "42P01") {
      return fail(
        "Table public.schema_migrations not found — the migrations ledger is missing in this database. " +
          "It is created by supabase/init-scripts/01-apply-migrations.sh / scripts/db/setup.mjs; " +
          "apply migrations first (bun run db:setup).",
      );
    }
    return fail(dbErrorMessage(e));
  }
  return ok({ migrations: rows, count: rows.length });
}

async function toolMigrationStatus(): Promise<ToolResult> {
  let files: string[];
  try {
    files = readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort();
  } catch (e) {
    return fail(`Cannot read migrations directory ${MIGRATIONS_DIR}: ${dbErrorMessage(e)}`);
  }

  let appliedSet = new Set<string>();
  let note: string | undefined;
  try {
    const { rows } = await withReadOnlyTxn((c) =>
      c.query(`SELECT filename FROM public.schema_migrations`),
    );
    appliedSet = new Set(rows.map((r) => r.filename));
  } catch (e) {
    const err = e as { code?: string };
    if (err?.code === "42P01") {
      note =
        "public.schema_migrations is missing — treating the ledger as empty (nothing applied yet). " +
        "Run migrations first (bun run db:setup).";
    } else {
      return fail(dbErrorMessage(e));
    }
  }

  const unapplied = files.filter((f) => !appliedSet.has(f));
  return ok({
    files: files.length,
    applied: appliedSet.size,
    unapplied,
    ...(note ? { note } : {}),
  });
}

async function toolListStorageObjects(args: Record<string, unknown>): Promise<ToolResult> {
  let bucket: string | undefined;
  if (args.bucket !== undefined && args.bucket !== null && args.bucket !== "") {
    if (typeof args.bucket !== "string" || !IDENT_RE.test(args.bucket.trim())) {
      return fail(
        `Invalid bucket name '${String(args.bucket)}': identifier characters only (letters, digits, _).`,
      );
    }
    bucket = args.bucket.trim();
  }
  try {
    const { rows } = await withReadOnlyTxn((c) =>
      bucket
        ? c.query(
            `SELECT bucket_id, name FROM storage.objects WHERE bucket_id = $1 ORDER BY bucket_id, name LIMIT 100`,
            [bucket],
          )
        : c.query(`SELECT bucket_id, name FROM storage.objects ORDER BY bucket_id, name LIMIT 100`),
    );
    return ok({ bucket: bucket ?? null, objects: rows, count: rows.length });
  } catch (e) {
    const err = e as { code?: string };
    if (err?.code === "42P01") {
      return fail(
        "Table storage.objects not found — the 'storage' schema is not initialized in this local stack. " +
          "Initialize the Supabase storage API (docker-compose.supabase.yml / storage service) first.",
      );
    }
    return fail(dbErrorMessage(e));
  }
}

const INTEGRATION_ENV_KEYS = [
  "SMTP_HOST",
  "SMTP_PORT",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_CHANNEL_ID",
  "N8N_BASE_URL",
  "OLLAMA_BASE_URL",
  "AI_PROVIDER_ORDER",
  "MEILISEARCH_HOST",
  "REDIS_URL",
] as const;

async function toolIntegrationEnvStatus(): Promise<ToolResult> {
  const status: Record<string, boolean> = {};
  for (const key of INTEGRATION_ENV_KEYS) {
    const inProcess = process.env[key] !== undefined && process.env[key] !== "";
    status[key] = inProcess || envFileHasKey(key);
  }
  return ok({
    keys_checked: INTEGRATION_ENV_KEYS,
    set: status,
    sources: ["process.env", `${REPO_ROOT}/.env.local`, `${REPO_ROOT}/.env`],
    note: "Only true/false is reported; values are never exposed.",
  });
}

async function toolAppHealth(): Promise<ToolResult> {
  try {
    const res = await fetch(APP_HEALTH_URL, { signal: AbortSignal.timeout(3000) });
    return ok({ url: APP_HEALTH_URL, status_code: res.status, ok: res.ok });
  } catch (e) {
    return fail(`Cannot reach ${APP_HEALTH_URL}: ${dbErrorMessage(e)} (is the Next.js app running?)`);
  }
}

/* ------------------------------------------------------------------ */
/* Реестр инструментов + JSON Schema                                   */
/* ------------------------------------------------------------------ */

const TOOLS = [
  {
    name: "db_status",
    description:
      "PostgreSQL health card: server version(), current_database(), current_user, pg_postmaster_start_time(). Read-only.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: toolDbStatus,
  },
  {
    name: "list_public_tables",
    description:
      "List all tables in schema 'public': name, approximate row count (pg_class.reltuples; -1 = never ANALYZEd), total size (pg_total_relation_size), column count. Read-only.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: toolListPublicTables,
  },
  {
    name: "describe_table",
    description:
      "Describe a table: columns (name, type, nullable, default), primary key and foreign keys — from information_schema. Accepts 'table' or 'schema.table'. Read-only.",
    inputSchema: {
      type: "object",
      properties: {
        table: {
          type: "string",
          description: "Table name, e.g. 'profiles' or 'public.profiles'",
        },
      },
      required: ["table"],
      additionalProperties: false,
    },
    handler: toolDescribeTable,
  },
  {
    name: "run_select_sql",
    description:
      "Execute a single read-only SELECT/WITH statement in a READ ONLY transaction. DML/DDL keywords are rejected; rows are capped at 200, payload at 50KB; a LIMIT 200 is applied automatically when the query has none. Read-only.",
    inputSchema: {
      type: "object",
      properties: {
        sql: {
          type: "string",
          description: "A single SELECT/WITH statement, e.g. 'SELECT id, email FROM profiles LIMIT 10'",
        },
      },
      required: ["sql"],
      additionalProperties: false,
    },
    handler: toolRunSelectSql,
  },
  {
    name: "count_rows",
    description:
      "Row count for a table with an optional WHERE expression. Table name is validated against information_schema (injection-safe). Read-only.",
    inputSchema: {
      type: "object",
      properties: {
        table: { type: "string", description: "Table name, e.g. 'profiles' or 'public.orders'" },
        where: {
          type: "string",
          description: "Optional SQL boolean expression, e.g. \"role = 'customer'\" (no ';' or comments)",
        },
      },
      required: ["table"],
      additionalProperties: false,
    },
    handler: toolCountRows,
  },
  {
    name: "list_migrations",
    description:
      "List applied migrations from the local ledger public.schema_migrations (filename, applied_at). Clear error if the ledger table does not exist. Read-only.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: toolListMigrations,
  },
  {
    name: "migration_status",
    description:
      "Compare supabase/migrations/*.sql files on disk with the public.schema_migrations ledger: returns {files, applied, unapplied[]}. Read-only.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: toolMigrationStatus,
  },
  {
    name: "list_storage_objects",
    description:
      "List up to 100 storage objects (bucket_id, name) from storage.objects, optionally filtered by bucket. Clear error if the storage schema is not initialized. Read-only.",
    inputSchema: {
      type: "object",
      properties: {
        bucket: { type: "string", description: "Optional bucket id filter, e.g. 'product-media'" },
      },
      additionalProperties: false,
    },
    handler: toolListStorageObjects,
  },
  {
    name: "integration_env_status",
    description:
      "Report which integration env vars are SET (SMTP_HOST, SMTP_PORT, TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL_ID, N8N_BASE_URL, OLLAMA_BASE_URL, AI_PROVIDER_ORDER, MEILISEARCH_HOST, REDIS_URL) — true/false only, values are never exposed.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: toolIntegrationEnvStatus,
  },
  {
    name: "app_health",
    description:
      "GET http://127.0.0.1:3000/api/health/live (local Next.js app) → {status_code, ok}. The ONLY network call this server makes, and it never leaves localhost. Read-only.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: toolAppHealth,
  },
] as const;

const TOOL_HANDLERS = new Map<string, (args: Record<string, unknown>) => Promise<ToolResult>>(
  TOOLS.map((t) => [t.name, t.handler as (args: Record<string, unknown>) => Promise<ToolResult>]),
);

const TOOL_DEFS = TOOLS.map(({ name, description, inputSchema }) => ({
  name,
  description,
  inputSchema,
}));

/* ------------------------------------------------------------------ */
/* JSON-RPC 2.0 / MCP поверх HTTP                                      */
/* ------------------------------------------------------------------ */

const MCP_PROTOCOL_VERSION = "2024-11-05";

function jsonRpcResult(id: unknown, result: unknown): Response {
  return Response.json({ jsonrpc: "2.0", id, result }, { status: 200 });
}

function jsonRpcError(id: unknown, code: number, message: string, status = 200): Response {
  return Response.json({ jsonrpc: "2.0", id, error: { code, message } }, { status });
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Accept, Mcp-Session-Id",
};

async function handleRpc(msg: {
  jsonrpc?: string;
  id?: unknown;
  method?: unknown;
  params?: unknown;
}): Promise<Response | null> {
  const id = msg.id ?? null;
  const method = typeof msg.method === "string" ? msg.method : "";

  // Уведомления (без id) — 202, тела нет.
  if (method.startsWith("notifications/")) {
    return new Response(null, { status: 202, headers: CORS_HEADERS });
  }

  switch (method) {
    case "initialize":
      return jsonRpcResult(id, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: "conditera-local-mcp", version: "1.0.0" },
        instructions:
          "Local read-only MCP server for the CONDITERA embedded Supabase stack (PG 127.0.0.1:54329/conditera + local migration files). No cloud, no PAT. Tools: db introspection, SELECT-only SQL, migrations status, storage listing, integration env flags, app health.",
      });
    case "ping":
      return jsonRpcResult(id, {});
    case "tools/list":
      return jsonRpcResult(id, { tools: TOOL_DEFS });
    case "tools/call": {
      const params = (msg.params && typeof msg.params === "object" ? msg.params : {}) as {
        name?: unknown;
        arguments?: unknown;
      };
      const name = typeof params.name === "string" ? params.name : "";
      const args =
        params.arguments && typeof params.arguments === "object"
          ? (params.arguments as Record<string, unknown>)
          : {};

      if (!name || !TOOL_HANDLERS.has(name)) {
        return jsonRpcResult(id, fail(`Unknown tool: '${name}'. Available: ${[...TOOL_HANDLERS.keys()].join(", ")}`));
      }
      try {
        const result = await TOOL_HANDLERS.get(name)!(args);
        return jsonRpcResult(id, result);
      } catch (e) {
        return jsonRpcResult(id, fail(dbErrorMessage(e)));
      }
    }
    default:
      if (method === "") {
        return jsonRpcError(id, -32600, "Invalid Request: 'method' is required");
      }
      return jsonRpcError(id, -32601, `Method not found: ${method}`);
  }
}

const server = Bun.serve({
  port: PORT,
  hostname: HOST,
  async fetch(req) {
    const url = new URL(req.url);

    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (url.pathname !== "/mcp") {
      return Response.json(
        { error: "Not found. The MCP endpoint is POST /mcp." },
        { status: 404, headers: CORS_HEADERS },
      );
    }

    if (req.method === "GET") {
      return Response.json(
        {
          error:
            "Method not allowed. This MCP endpoint speaks JSON-RPC 2.0 over POST. " +
            'Example: curl -X POST http://localhost:3111/mcp -H "Content-Type: application/json" ' +
            '-d \'{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"curl","version":"0"}}}\'',
        },
        { status: 405, headers: { ...CORS_HEADERS, Allow: "POST, OPTIONS" } },
      );
    }

    if (req.method !== "POST") {
      return Response.json(
        { error: "Method not allowed. Use POST with a JSON-RPC 2.0 body." },
        { status: 405, headers: { ...CORS_HEADERS, Allow: "POST, OPTIONS" } },
      );
    }

    let msg: { jsonrpc?: string; id?: unknown; method?: unknown; params?: unknown };
    try {
      msg = await req.json();
    } catch {
      return Response.json(
        { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error: request body is not valid JSON" } },
        { status: 400, headers: CORS_HEADERS },
      );
    }

    const resp = await handleRpc(msg);
    if (resp) return resp;
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32603, message: "Internal error: unhandled request" } },
      { status: 200, headers: CORS_HEADERS },
    );
  },
});

console.log(
  `MCP conditera-local-mcp listening on :${PORT}, tools: ${TOOL_DEFS.length}, DATABASE_URL is set: ${Boolean(DATABASE_URL)}`,
);

// Стартовая проверка связности с локальной БД (не прерываем работу при недоступности).
void pool
  .query("SELECT 1")
  .then(() => console.log("[mcp] Postgres probe OK (embedded PG via DATABASE_URL)"))
  .catch((e) =>
    console.warn(
      `[mcp] WARNING: Postgres probe failed at startup — db tools will return errors until it is reachable: ${dbErrorMessage(e)}`,
    ),
  );

function shutdown() {
  console.log("[mcp] Shutting down…");
  void pool.end().catch(() => {});
  server.stop(true);
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
