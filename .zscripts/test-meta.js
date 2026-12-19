const http = require("http");
function get(path) {
  return new Promise((resolve) => {
    const req = http.get(path, (res) => {
      let data = "";
      res.on("data", c => data += c);
      res.on("end", () => resolve({status: res.statusCode, body: data.slice(0,200)}));
    });
    req.on("error", (e) => resolve({error: e.message}));
    req.setTimeout(5000, () => { req.destroy(); resolve({error: "timeout"}); });
  });
}
Promise.all([
  get("http://conditera-supabase-meta:8080/meta"),
  get("http://conditera-supabase-kong:8000/"),
]).then(results => {
  results.forEach((r, i) => console.log(i, JSON.stringify(r)));
  process.exit(0);
});
