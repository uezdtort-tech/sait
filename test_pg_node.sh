#!/bin/bash
docker exec conditera-web sh -c "node -e "const {Client} = require(pg); const c = new Client({host: "pgbouncer", port: 6432, user: "conditera", database: "conditera"}); c.connect().then(() => c.query("SELECT 1").then(r => console.log(JSON.stringify(r.rows))).catch(e => console.log("ERR:", e.message)).finally(() => c.end())).catch(e => console.log("CONN ERR:", e.message));" 2>&1"
