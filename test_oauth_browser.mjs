import { spawn } from 'child_process';

// Используем agent-browser CLI для открытия сайта и тестирования OAuth
const agentBrowser = spawn('agent-browser', ['open', 'http://localhost:3000'], {
  stdio: ['pipe', 'pipe', 'pipe']
});

let output = '';
agentBrowser.stdout.on('data', (data) => {
  output += data.toString();
  console.log('STDOUT:', data.toString());
});

agentBrowser.stderr.on('data', (data) => {
  console.log('STDERR:', data.toString());
});

agentBrowser.on('close', (code) => {
  console.log('EXIT CODE:', code);
  console.log('FULL OUTPUT:', output);
});

// Таймаут 30 секунд
setTimeout(() => {
  agentBrowser.kill();
  console.log('TIMEOUT - killed process');
}, 30000);
