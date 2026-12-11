import http from 'http';
const req = http.request({
  hostname: 'conditera-supabase-kong',
  port: 8000,
  path: '/',
  timeout: 5000
}, res => {
  console.log('STATUS:' + res.statusCode);
  res.resume();
});
req.on('error', e => console.log('ERROR:' + e.message));
req.on('timeout', () => { console.log('TIMEOUT'); req.destroy(); });
req.end();