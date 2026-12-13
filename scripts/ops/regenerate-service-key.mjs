#!/usr/bin/env node
// ============================================================================
// scripts/ops/regenerate-service-key.mjs
// ============================================================================
// Перегенерация Supabase-ключей (service_role / anon) под ДЕЙСТВУЮЩИЙ
// JWT_SECRET — формат ТОЧНО совпадает с scripts/db/setup.mjs
// (generateSupabaseJwt): header {alg:HS256,typ:JWT}, payload
// {role, iss:"local", iat, exp:+10 лет}, подпись HMAC-SHA256(base64url).
//
// ЗАЧЕМ (prod-инцидент 2026-12-13): в .env.production хоста лежал
// SUPABASE_SERVICE_ROLE_KEY с повреждённым payload-сегментом (не декодируется
// как JSON) → GoTrue/PostgREST отвечали «invalid JWT: unable to parse or
// verify signature ... could not JSON decode claim». Анонимный ключ при этом
// был валиден и подписан тем же JWT_SECRET — то есть чинится только
// перегенерацией от того же секрета.
//
// ИСПОЛЬЗОВАНИЕ (на хосте, в каталоге репозитория):
//   JWT_SECRET=$(grep '^JWT_SECRET=' .env.production | cut -d= -f2-) \
//     node scripts/ops/regenerate-service-key.mjs
//   # опционально пересоздать и anon-ключ:
//   JWT_SECRET=... node scripts/ops/regenerate-service-key.mjs --anon
//
// Затем ВРУЧНУЮ вставить выведенные значения в .env И .env.production хоста
// (SUPABASE_SERVICE_ROLE_KEY / NEXT_PUBLIC_SUPABASE_ANON_KEY) и перезапустить
// стек: docker compose -f docker-compose.yml -f docker-compose.supabase.yml
// up -d --force-recreate web supabase-kong supabase-auth supabase-rest.
//
// БЕЗОПАСНОСТЬ:
//   • JWT_SECRET берётся ТОЛЬКО из окружения — дефолтов и захардкоженных
//     секретов нет (см. удалённый gen_service_jwt.mjs с утечкой в коде);
//   • секрет НЕ пишется в файлы этим скриптом — вывод в stdout для
//     копирования владельцем; НЕ вставляйте его в тикеты/логи/чаты.
// ============================================================================

import crypto from "node:crypto";

const jwtSecret = process.env.JWT_SECRET?.trim();
if (!jwtSecret) {
  console.error(
    "[regenerate-service-key] JWT_SECRET не задан.\n" +
      "Запуск: JWT_SECRET=$(grep '^JWT_SECRET=' .env.production | cut -d= -f2-) " +
      "node scripts/ops/regenerate-service-key.mjs"
  );
  process.exit(1);
}

// Пустой/заглушечный секрет нельзя принять молча: ключи, подписанные им,
// не пройдут проверку Kong/GoTrue, использующих РЕАЛЬНЫЙ секрет стека.
if (
  jwtSecret.length < 32 ||
  /^(change_me|stub|test|secret|my-super-secret)/i.test(jwtSecret)
) {
  console.error(
    "[regenerate-service-key] JWT_SECRET выглядит заглушкой (короткий или " +
      "CHANGE_ME_*). Возьмите реальный секрет стека из .env.production хоста —" +
      " тот, которым подписан текущий валидный NEXT_PUBLIC_SUPABASE_ANON_KEY."
  );
  process.exit(1);
}

const generateSupabaseJwt = (role, secret) => {
  const b64u = (buf) => Buffer.from(buf).toString("base64url");
  const header = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64u(
    JSON.stringify({
      role,
      iss: "local",
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 10 * 365 * 24 * 3600,
    })
  );
  const data = `${header}.${payload}`;
  const sig = crypto.createHmac("sha256", secret).update(data).digest("base64url");
  return `${data}.${sig}`;
};

const serviceKey = generateSupabaseJwt("service_role", jwtSecret);

console.log("# Вставить в .env и .env.production хоста (значения — секреты):");
console.log(`SUPABASE_SERVICE_ROLE_KEY=${serviceKey}`);

if (process.argv.includes("--anon")) {
  console.log(`NEXT_PUBLIC_SUPABASE_ANON_KEY=${generateSupabaseJwt("anon", jwtSecret)}`);
}

console.log(
  "\n# Проверка после перезапуска стека:\n" +
    "#   curl -s -H \"Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY\" \\\n" +
    "#     https://conditera.ru/api/auth/v1/health | head -c 200\n" +
    "# Ожидание: JSON-ответ GoTrue (не «invalid JWT ... could not JSON decode claim»)."
);
