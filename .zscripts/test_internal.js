async function test() {
  try {
    const r1 = await fetch("http://conditera-caddy:80/auth/v1/health");
    console.log("Caddy /auth/v1/health:", r1.status);
  } catch(e) { console.log("Caddy /auth/v1/health ERROR:", e.message); }
  try {
    const r2 = await fetch("http://conditera-caddy:80/rest/v1/");
    console.log("Caddy /rest/v1/:", r2.status);
  } catch(e) { console.log("Caddy /rest/v1/ ERROR:", e.message); }
}
test();