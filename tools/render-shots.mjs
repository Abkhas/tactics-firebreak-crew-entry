// Screenshot pipeline: serves game/ locally, opens each named scene in headless
// Chrome through the DevTools protocol, waits for the page to say it is ready
// (window.__shotReady), and captures exactly the 1280x800 board as a PNG.
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const gameDir = join(root, 'game');
const outDir = join(root, 'screenshots');
const shots = JSON.parse(readFileSync(join(root, 'shots.json'), 'utf8'));
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const W = 1280;
const H = 800;

const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
};
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const path = join(gameDir, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
  if (!path.startsWith(gameDir) || !existsSync(path)) {
    res.writeHead(404);
    res.end('not found');
    return;
  }
  res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' });
  res.end(readFileSync(path));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
mkdirSync(outDir, { recursive: true });

const profile = join(root, `.chrome-shots-${process.pid}`);
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  `--window-size=${W},${H}`, '--remote-debugging-port=0', `--user-data-dir=${profile}`,
], { stdio: 'pipe' });

const wsUrl = await new Promise((resolve, reject) => {
  let buf = '';
  chrome.stderr.on('data', (d) => {
    buf += d.toString();
    const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (m) resolve(m[1]);
  });
  chrome.on('exit', () => reject(new Error('chrome exited')));
});

const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
});
const send = (method, params = {}, sessionId) =>
  new Promise((resolve) => {
    const mid = ++id;
    pending.set(mid, resolve);
    ws.send(JSON.stringify({ id: mid, method, params, sessionId }));
  });

for (const shot of shots) {
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
  const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?${shot.query}` }, sessionId);

  let ready = false;
  for (let i = 0; i < 120 && !ready; i++) {
    const res = await send('Runtime.evaluate', { expression: 'window.__shotReady === true', returnByValue: true }, sessionId);
    ready = res.result?.result?.value === true;
    if (!ready) await new Promise((r) => setTimeout(r, 100));
  }
  if (!ready) throw new Error(`scene ${shot.query} never became ready`);

  // Fit the emulated viewport to the board; the page repaints its static shot on resize.
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false }, sessionId);
  await new Promise((r) => setTimeout(r, 400));

  // JPEG keeps a full-detail render under the screenshot size cap.
  const jpeg = shot.name.endsWith('.jpg') || shot.name.endsWith('.jpeg');
  const capture = await send('Page.captureScreenshot', jpeg ? { format: 'jpeg', quality: 88 } : { format: 'png' }, sessionId);
  const file = join(outDir, shot.name);
  writeFileSync(file, Buffer.from(capture.result.data, 'base64'));
  console.log(`${shot.name}: ${readFileSync(file).length} bytes`);
  await send('Target.closeTarget', { targetId });
}

ws.close();
chrome.kill();
server.close();
process.exit(0);
