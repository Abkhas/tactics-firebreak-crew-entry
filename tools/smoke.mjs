// Smoke test: opens the live game in headless Chrome, clicks a crew chip,
// the END ROUND button and an out-of-reach hex, aims with E and wets a hex,
// then checks what changed. Also checks that every hex centre reads back as
// the same hex from fromPixel.
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { centre, fromPixel } from '../game/src/grid.js';
import { BOARD, TERRAIN } from '../game/src/config.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const gameDir = join(root, 'game');
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const W = BOARD.width;
const H = BOARD.height;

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

const profile = join(root, `.chrome-smoke-${process.pid}`);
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
const pageErrors = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.method === 'Runtime.exceptionThrown') {
    pageErrors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
  }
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

const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
await send('Page.enable', {}, sessionId);
await send('Runtime.enable', {}, sessionId);
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false }, sessionId);
await send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?seed=5` }, sessionId);
await new Promise((r) => setTimeout(r, 900));

const evaluate = async (expression) => {
  const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
  if (res.result?.exceptionDetails) throw new Error(JSON.stringify(res.result.exceptionDetails));
  return res.result?.result?.value;
};

// Canvas clicks are dispatched at CSS pixels; the canvas is fitted to the window.
const click = async (boardX, boardY) => {
  await evaluate(`(() => {
    const c = document.getElementById('board');
    const r = c.getBoundingClientRect();
    const x = r.left + ${boardX} * (r.width / ${W});
    const y = r.top + ${boardY} * (r.height / ${H});
    for (const type of ['mousemove', 'click']) c.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));
  })()`);
  await new Promise((r) => setTimeout(r, 120));
};

const results = [];
const check = (name, ok, detail) => results.push({ name, ok, detail });

// Every hex centre must read back as the same hex.
let misread = 0;
for (let r = 0; r < BOARD.rows; r++) {
  for (let c = 0; c < BOARD.cols; c++) {
    const p = centre(c, r);
    const h = fromPixel(p.x, p.y);
    if (h.c !== c || h.r !== r) misread++;
  }
}
check('hex pixel round-trip', misread === 0, `${misread} hexes misread`);

const start = await evaluate(`(() => { const g = window.__game; return { round: g.state.round, selected: g.ui.selected, regions: g.ui.regions.length }; })()`);
check('boots with regions', start.regions >= 5, JSON.stringify(start));
check('starts on round 1', start.round === 1, `round ${start.round}`);

// Click the sawyer chip in the turn order.
const chip = await evaluate(`(() => { const r = window.__game.ui.regions.find((x) => x.id === 'unit:sawyer'); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; })()`);
await click(chip.x, chip.y);
const afterChip = await evaluate(`window.__game.ui.selected`);
check('turn chip selects the unit', afterChip === 'sawyer', afterChip);

// Click END ROUND.
const end = await evaluate(`(() => { const r = window.__game.ui.regions.find((x) => x.id === 'endRound'); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; })()`);
await click(end.x, end.y);
const afterEnd = await evaluate(`(() => { const g = window.__game; return { round: g.state.round, attempts: g.state.ledger.rounds.length }; })()`);
check('end round advances and the front moves', afterEnd.round === 2 && afterEnd.attempts === 1, JSON.stringify(afterEnd));

// Click a hex far from the dozer: no move, but a reason line.
const w = Math.sqrt(3) * BOARD.size;
const before = await evaluate(`(() => { const u = window.__game.state.crew.find((x) => x.id === 'dozer'); return { c: u.c, r: u.r }; })()`);
await evaluate(`window.__game.ui.selected = 'dozer'`);
await click(22 + w * 13.5 + w / 2, 92 + 1.5 * BOARD.size * 3 + BOARD.size);
const afterMove = await evaluate(`(() => { const g = window.__game; const u = g.state.crew.find((x) => x.id === 'dozer'); return { c: u.c, r: u.r, toast: g.ui.toast?.text ?? null }; })()`);
check('unreachable click explains itself', afterMove.c === before.c && afterMove.toast !== null, JSON.stringify(afterMove));

// Aim with E and click a burnable neighbour: the pumper wets it.
await evaluate(`window.__game.ui.selected = 'pumper'`);
await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e' }))`);
await new Promise((r) => setTimeout(r, 100));
const aim = await evaluate(`window.__game.ui.mode`);
check('E enters aim mode', aim === 'aim', aim);
const pumper = await evaluate(`(() => { const u = window.__game.state.crew.find((x) => x.id === 'pumper'); return { c: u.c, r: u.r }; })()`);
const info = await evaluate(`(() => { const g = window.__game; return { terrain: Array.from(g.state.terrain), wet: [...g.state.wet.keys()], cut: [...g.state.cut.keys()], crew: g.state.crew.filter((u) => u.alive).map((u) => ({ c: u.c, r: u.r })) }; })()`);
const burnable = new Set(Object.entries(TERRAIN).filter(([, t]) => t.fuel > 0).map(([id]) => id));
const spot = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dc, dr]) => ({ c: pumper.c + dc, r: pumper.r + dr }))
  .find((h) => h.c >= 0 && h.r >= 0 && h.c < BOARD.cols && h.r < BOARD.rows
    && !info.crew.some((x) => x.c === h.c && x.r === h.r)
    && burnable.has(info.terrain[h.r * BOARD.cols + h.c])
    && !info.wet.includes(h.r * BOARD.cols + h.c) && !info.cut.includes(h.r * BOARD.cols + h.c));
const spotPx = centre(spot.c, spot.r);
const target = { x: 22 + spotPx.x, y: 92 + spotPx.y, hex: spot };
await click(target.x, target.y);
const afterAction = await evaluate(`(() => { const g = window.__game; const u = g.state.crew.find((x) => x.id === 'pumper'); return { acted: u.acted, wet: g.state.wet.size, toast: g.ui.toast?.text ?? null, mode: g.ui.mode }; })()`);
check('aim click spends the action', afterAction.acted === true && afterAction.wet >= 1, JSON.stringify(afterAction));

for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.name}${r.ok ? '' : ` (${r.detail})`}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`${results.length - failed} passed, ${failed} failed`);
for (const e of pageErrors) console.log('PAGE ERROR', e.split('\n')[0]);

ws.close();
chrome.kill();
server.close();
process.exit(failed || pageErrors.length ? 1 : 0);
