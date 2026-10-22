#!/usr/bin/env node
/**
 * scripts/restore-demo-password.mjs <email> <password>
 * Восстановление демо-пароля после recovery-тестов (bcrypt + чистка reset-токенов).
 * Только для локальной dev-среды (работает напрямую с embedded PG).
 */
import { readFileSync } from "node:fs";
import pg from "pg";
import bcrypt from "bcryptjs";

const [email, password] = process.argv.slice(2);
if (!email || !password) {
  console.error("usage: node scripts/restore-demo-password.mjs <email> <password>");
  process.exit(2);
}
const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split("\n").filter((l) => l.includes("="))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; })
);
const c = new pg.Client({ connectionString: env.DATABASE_URL });
await c.connect();
const hash = bcrypt.hashSync(password, 10);
const r = await c.query("UPDATE profiles SET password_hash=$1 WHERE email=$2 RETURNING id", [hash, email]);
if (r.rows.length === 0) {
  console.error("user not found:", email);
  await c.end();
  process.exit(1);
}
await c.query("DELETE FROM password_reset_tokens WHERE user_id=$1", [r.rows[0].id]);
console.log(`restored: ${email} → password updated, reset tokens cleared`);
await c.end();
