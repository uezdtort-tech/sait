import crypto from "crypto";
const jwtSecret = process.env.JWT_SECRET || "VlzS5XwKxXnKIldGef8eZaGD/DvuvIwmbZCQEtlAg/AaEaVHbmz8CQU/YmNYhGxF";
const header = Buffer.from(JSON.stringify({alg: "HS256", typ: "JWT"})).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const payload = Buffer.from(JSON.stringify({
  role: "service_role",
  iss: "supabase",
  iat: now,
  exp: now + 86400 * 365,
  aud: "authenticated",
  sub: "service_role"
})).toString("base64url");
const signingInput = header + "." + payload;
const signature = crypto.createHmac("sha256", jwtSecret).update(signingInput).digest("base64url");
const jwt = signingInput + "." + signature;
console.log(jwt);
