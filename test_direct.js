const { Pool } = require("pg");
const p = new Pool({
  host: "conditera-db",
  port: 5432,
  user: "conditera",
  password: process.env.PGPASSWORD,
  database: "conditera",
});
p.query("SELECT 1").then(() => {
  console.log("DIRECT CONNECT OK");
  p.end();
}).catch(e => {
  console.error("DIRECT CONNECT ERROR:", e.message);
  p.end();
});