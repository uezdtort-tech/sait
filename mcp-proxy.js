const net = require("net");
const server = net.createServer((socket) => {
  const upstream = net.createConnection({ host: "127.0.0.1", port: 3112 });
  socket.pipe(upstream);
  upstream.pipe(socket);
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
});
server.listen(3111, "0.0.0.0", () => {
  console.log("MCP proxy listening on 0.0.0.0:3111");
});
