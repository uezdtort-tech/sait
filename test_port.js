const net = require('net');
const s = new net.Socket();
let done = false;
s.connect(5432, 'pgbouncer', () => {
  done = true;
  console.log('pgbouncer port OPEN');
  s.end();
});
s.on('error', (e) => {
  if (!done) console.log('pgbouncer port CLOSED:', e.message);
  s.end();
});
s.on('timeout', () => {
  if (!done) console.log('pgbouncer TIMEOUT');
  s.end();
});
s.setTimeout(5000);
