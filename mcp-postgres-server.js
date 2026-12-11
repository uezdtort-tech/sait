const { createServer } = require("http");
const { Pool } = require("pg");

const pool = new Pool({
  host: process.env.PGHOST || "pgbouncer",
  port: parseInt(process.env.PGPORT || "6432", 10),
  user: process.env.PGUSER || "conditera",
  password: process.env.PGPASSWORD,
  database: process.env.PGDATABASE || "conditera",
});

const PORT = parseInt(process.env.PORT || "3111", 10);

const methods = {
  initialize: async (params) => ({
    protocolVersion: "2024-11-05",
    capabilities: { tools: {}, resources: {} },
    serverInfo: { name: "supabase-mcp-postgres-local", version: "1.0.0" },
    instructions: "Local PostgreSQL MCP server for conditera.ru. Connects via pgbouncer:6432 to conditera-db:5432/conditera. No cloud connection.",
  }),
  "tools/list": async () => {
    try {
      const { rows } = await pool.query("SELECT table_name, table_schema FROM information_schema.tables ORDER BY table_schema, table_name");
      const tools = rows.map(row => ({
        name: "query_" + row.table_schema + "_" + row.table_name,
        description: "SELECT * FROM " + row.table_schema + "." + row.table_name,
        inputSchema: {
          type: "object",
          properties: { sql: { type: "string", description: "SQL query to execute" } },
          required: ["sql"],
        },
      }));
      tools.unshift({
        name: "execute_sql",
        description: "Execute a SQL query against the local PostgreSQL database via PgBouncer",
        inputSchema: {
          type: "object",
          properties: { sql: { type: "string", description: "SQL query to execute" } },
          required: ["sql"],
        },
      });
      return { tools };
    } catch (err) {
      return { tools: [], error: err.message };
    }
  },
  "tools/call": async (params) => {
    const { name, arguments: args } = params;
    try {
      if (name === "execute_sql") {
        const { rows } = await pool.query(args.sql);
        return {
          content: [{ type: "text", text: JSON.stringify({ rowCount: rows.length, rows }, null, 2) }],
        };
      }
      const match = name.match(/^query_([^_]+)_(.+)$/);
      if (match) {
        const schema = match[1];
        const tableName = match[2];
        const { rows } = await pool.query("SELECT * FROM " + schema + "." + tableName + " LIMIT 100");
        return {
          content: [{ type: "text", text: JSON.stringify({ rowCount: rows.length, rows }, null, 2) }],
        };
      }
      throw new Error("Unknown tool: " + name);
    } catch (err) {
      return {
        content: [{ type: "text", text: JSON.stringify({ error: err.message }, null, 2) }],
        isError: true,
      };
    }
  },
};

function parseMCPMessage(body) {
  try {
    return JSON.parse(body);
  } catch (e) {
    return null;
  }
}

const server = createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, Accept");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === "GET" && req.url === "/mcp") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
    });
    res.write(": connected\n\n");
    return;
  }

  if (req.method === "POST" && req.url === "/mcp") {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", async () => {
      const msg = parseMCPMessage(body);
      if (!msg || !msg.method) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32700, message: "Parse error" }, id: null }));
        return;
      }

      const handler = methods[msg.method];
      if (!handler) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          jsonrpc: "2.0",
          error: { code: -32601, message: "Method not found: " + msg.method },
          id: msg.id,
        }));
        return;
      }

      try {
        const result = await handler(msg.params);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", result, id: msg.id }));
      } catch (err) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          jsonrpc: "2.0",
          error: { code: -32603, message: err.message },
          id: msg.id,
        }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end("Not found");
});

pool.on("connect", () => {
  console.log("MCP PostgreSQL: Connected via PgBouncer to local database");
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("MCP PostgreSQL server listening on http://0.0.0.0:" + PORT + "/mcp");
  console.log("Database: pgbouncer:6432 -> conditera-db:5432/conditera (local, no cloud)\n");
});

process.on("SIGTERM", () => {
  pool.end();
  server.close();
  process.exit(0);
});