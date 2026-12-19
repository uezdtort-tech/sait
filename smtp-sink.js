const net = require("net");
const s = net.createServer(c => {
  c.write("220 smtp-sink ready\r\n");
  c.on("data", d => c.write("250 OK\r\n"));
});
s.listen(2525, "0.0.0.0");
console.log("SMTP sink listening on 2525");
