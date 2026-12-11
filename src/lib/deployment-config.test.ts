import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const appCompose = readFileSync(resolve(root, "docker-compose.yml"), "utf8");
const supabaseCompose = readFileSync(resolve(root, "docker-compose.supabase.yml"), "utf8");

describe("production Compose connectivity", () => {
  it("routes web traffic to the PgBouncer container port and n8n service", () => {
    expect(appCompose).toContain("@pgbouncer:5432/conditera");
    expect(appCompose).toContain("N8N_BASE_URL=http://n8n:5678");
    expect(appCompose).toContain("N8N_WEBHOOK_BASE_URL=http://n8n:5678/webhook");
    expect(appCompose).toContain("N8N_WEBHOOK_SECRET=${N8N_WEBHOOK_SECRET:-}");
    expect(appCompose).toContain("N8N_WEBHOOK_URL=https://${DOMAIN:-conditera.ru}/n8n/");
    expect(appCompose).toContain("N8N_PROXY_HOPS=1");
    expect(appCompose).toContain("./scripts/n8n-entrypoint.sh:/usr/local/bin/conditera-n8n-entrypoint.sh:ro");
    expect(appCompose).toContain('command: ["sh", "/usr/local/bin/conditera-n8n-entrypoint.sh"]');
    expect(appCompose).toContain("DATABASES_DBNAME: conditera");
    expect(appCompose).not.toContain("DATABASES_NAME:");
    expect(appCompose).toContain("PGBOUNCER_LISTEN_PORT: 5432");
    expect(appCompose).toContain("PGBOUNCER_POOL_MODE: transaction");
  });

  it("keeps Supabase service dependencies and PostgREST URI on the Supabase database", () => {
    expect(supabaseCompose).toContain("PGRST_DB_URI: postgres://supabase:${POSTGRES_PASSWORD}@supabase-db:5432/supabase");
    expect(supabaseCompose).not.toContain("depends_on:\n      conditera-db:");
    expect(supabaseCompose).not.toContain("?schema=public");
  });
});
