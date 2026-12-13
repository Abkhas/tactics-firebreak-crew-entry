// Rendering: draws the hillside, the fire front, the crew and the whole HUD on
// one canvas. Every number it prints comes from the simulation's own state.
import { BOARD, COLORS, CREW, TERRAIN, WIND } from './config.js';
import { centre, hexPolygon, key } from './grid.js';
import { frontPreview, hexThreat } from './preview.js';
import { moveRange, actionTargets } from './abilities.js';
import { initiativeOrder, roundLabel } from './turn-order.js';
import { auditSummary, lastAttempts, ledgerSummary } from './ledger.js';
import { burnedCount, cabinsSaved, frontSize, score } from './sim.js';
import { windLabel } from './wind.js';

const ORIGIN = { x: 22, y: 92 };
const BOTTOM = { x: 22, y: 548, w: 698, h: 244 };
const SIDE = { x: 740, y: 92, w: 518 };

const FONT = '"Segoe UI", system-ui, sans-serif';
const MONO = '"Cascadia Mono", Consolas, monospace';

// ---- colour and detail helpers ---------------------------------------------

function rgbOf(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Lighten (t > 0) or darken (t < 0) a #rrggbb colour.
function shade(hex, t) {
  const [r, g, b] = rgbOf(hex);
  const f = (v) => Math.round(t >= 0 ? v + (255 - v) * t : v * (1 + t));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

// Stable per-hex jitter: a hex draws its tufts in the same spot every frame.
function jitter(c, r, n) {
  const v = Math.sin(c * 127.1 + r * 311.7 + n * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

function hexAt(state, c, r) {
  return centre(c, r);
}

function px(state, c, r) {
  const p = hexAt(state, c, r);
  return { x: ORIGIN.x + p.x, y: ORIGIN.y + p.y };
}

// ---- small drawing helpers -------------------------------------------------

function panel(ctx, x, y, w, h, opts = {}) {
  ctx.fillStyle = opts.fill ?? COLORS.panel;
  ctx.strokeStyle = opts.edge ?? COLORS.panelEdge;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, opts.radius ?? 8);
  ctx.fill();
  ctx.stroke();
}

function label(ctx, text, x, y, opts = {}) {
  ctx.fillStyle = opts.color ?? COLORS.dim;
  ctx.font = `${opts.weight ?? 700} ${opts.size ?? 12}px ${opts.mono ? MONO : FONT}`;
  ctx.textAlign = opts.align ?? 'left';
  ctx.textBaseline = opts.baseline ?? 'alphabetic';
  if (opts.tracking) {
    for (const ch of text) {
      ctx.fillText(ch, x, y);
      x += ctx.measureText(ch).width + opts.tracking;
    }
  } else {
    ctx.fillText(text, x, y);
  }
}

function chip(ctx, text, x, y, opts = {}) {
  ctx.font = `${700} ${opts.size ?? 11}px ${FONT}`;
  const w = ctx.measureText(text).width + (opts.padX ?? 10) * 2;
  const h = opts.h ?? 20;
  ctx.fillStyle = opts.fill ?? '#243026';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fill();
  if (opts.edge) {
    ctx.strokeStyle = opts.edge;
    ctx.stroke();
  }
  ctx.fillStyle = opts.color ?? COLORS.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + (opts.padX ?? 10), y + h / 2 + 0.5);
  return w;
}

function bar(ctx, x, y, w, h, frac, color, back = '#26312a') {
  ctx.fillStyle = back;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(2, w * Math.max(0, Math.min(1, frac))), h, h / 2);
  ctx.fill();
}

// ---- board -----------------------------------------------------------------

function drawHexBase(ctx, x, y, terrain, type, c, r) {
  const s = BOARD.size - 0.5;
  hexPolygon(ctx, x, y, s);
  // Light from the ridge: each hex is brighter at its top edge, darker at its foot.
  const g = ctx.createLinearGradient(x, y - s, x, y + s);
  g.addColorStop(0, shade(terrain.fill, 0.1));
  g.addColorStop(0.55, terrain.fill);
  g.addColorStop(1, shade(terrain.fill, -0.16));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = terrain.edge;
  ctx.lineWidth = 1;
  ctx.stroke();
  drawTerrainDetail(ctx, x, y, type, c, r);
}

function drawConifer(ctx, x, y, s, color) {
  ctx.fillStyle = color;
  for (let i = 0; i < 2; i++) {
    const w = s * (1 - i * 0.3);
    const yy = y - i * s * 0.7;
    ctx.beginPath();
    ctx.moveTo(x, yy - s * 1.1);
    ctx.lineTo(x + w, yy);
    ctx.lineTo(x - w, yy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(20,16,10,0.5)';
  ctx.fillRect(x - 0.8, y, 1.6, 3);
}

// Terrain read at a glance: timber, brush, grass, rock, creek, road and ridge
// each carry their own mark, so the board is legible without a legend.
function drawTerrainDetail(ctx, x, y, type, c, r) {
  if (type === 'timber') {
    for (let i = 0; i < 2; i++) {
      const ox = (jitter(c, r, i) - 0.5) * 20;
      const oy = (jitter(c, r, i + 5) - 0.5) * 12 + 4;
      drawConifer(ctx, x + ox, y + oy, 6 + 2 * jitter(c, r, i + 9), 'rgba(16,28,14,0.55)');
    }
  } else if (type === 'brush') {
    for (let i = 0; i < 3; i++) {
      const ox = (jitter(c, r, i) - 0.5) * 22;
      const oy = (jitter(c, r, i + 4) - 0.5) * 14 + 3;
      ctx.fillStyle = 'rgba(20,32,14,0.5)';
      ctx.beginPath();
      ctx.arc(x + ox, y + oy, 2.2 + jitter(c, r, i + 7) * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (type === 'grass') {
    ctx.strokeStyle = 'rgba(22,36,14,0.45)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const ox = (jitter(c, r, i) - 0.5) * 24;
      const oy = (jitter(c, r, i + 3) - 0.5) * 16 + 4;
      ctx.beginPath();
      ctx.moveTo(x + ox, y + oy);
      ctx.lineTo(x + ox - 2, y + oy - 4);
      ctx.moveTo(x + ox, y + oy);
      ctx.lineTo(x + ox + 2, y + oy - 4);
      ctx.stroke();
    }
  } else if (type === 'rock') {
    ctx.strokeStyle = 'rgba(30,30,26,0.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x - 12, y + 4);
    ctx.lineTo(x - 2, y - 6);
    ctx.lineTo(x + 9, y + 2);
    ctx.moveTo(x - 2, y - 6);
    ctx.lineTo(x + 2, y + 7);
    ctx.stroke();
  } else if (type === 'creek') {
    ctx.strokeStyle = 'rgba(170,220,245,0.4)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 2; i++) {
      const oy = -4 + i * 8;
      ctx.beginPath();
      ctx.moveTo(x - 13, y + oy);
      ctx.quadraticCurveTo(x - 5, y + oy - 3, x, y + oy);
      ctx.quadraticCurveTo(x + 6, y + oy + 3, x + 13, y + oy);
      ctx.stroke();
    }
  } else if (type === 'road') {
    ctx.fillStyle = 'rgba(40,32,20,0.4)';
    for (let i = 0; i < 4; i++) {
      const ox = (jitter(c, r, i) - 0.5) * 26;
      const oy = (jitter(c, r, i + 6) - 0.5) * 10;
      ctx.beginPath();
      ctx.arc(x + ox, y + oy + 4, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (type === 'ridge') {
    ctx.strokeStyle = 'rgba(255,250,220,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - 14, y - 2);
    ctx.quadraticCurveTo(x, y - 7, x + 14, y - 2);
    ctx.stroke();
  }
}

function drawWet(ctx, x, y) {
  hexPolygon(ctx, x, y, BOARD.size - 3);
  ctx.fillStyle = 'rgba(90,167,214,0.38)';
  ctx.fill();
  ctx.strokeStyle = COLORS.wet;
  ctx.setLineDash([3, 3]);
  ctx.stroke();
  ctx.setLineDash([]);
  label(ctx, '≈', x, y + 1, { color: '#c9ecff', size: 15, align: 'center', baseline: 'middle' });
}

function drawCut(ctx, x, y) {
  hexPolygon(ctx, x, y, BOARD.size - 3);
  ctx.fillStyle = 'rgba(232,224,194,0.16)';
  ctx.fill();
  ctx.strokeStyle = COLORS.cut;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(x - 8, y - 8);
  ctx.lineTo(x + 8, y + 8);
  ctx.moveTo(x + 8, y - 8);
  ctx.lineTo(x - 8, y + 8);
  ctx.strokeStyle = COLORS.cut;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawBurned(ctx, x, y) {
  hexPolygon(ctx, x, y, BOARD.size - 1);
  ctx.fillStyle = 'rgba(20,16,12,0.62)';
  ctx.fill();
}

function drawBurning(ctx, x, y, time, seed) {
  const flick = 0.5 + 0.5 * Math.sin(time / 140 + seed);
  const g = ctx.createRadialGradient(x, y, 2, x, y, BOARD.size);
  g.addColorStop(0, '#ffd27a');
  g.addColorStop(0.35, '#ff8a1e');
  g.addColorStop(1, 'rgba(180,50,10,0.15)');
  hexPolygon(ctx, x, y, BOARD.size - 1);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#ffb03a';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // three flame tongues
  for (let i = -1; i <= 1; i++) {
    const fx = x + i * 7;
    const h = 9 + 5 * (0.5 + 0.5 * Math.sin(time / 110 + seed + i));
    ctx.beginPath();
    ctx.moveTo(fx - 3.6, y + 5);
    ctx.quadraticCurveTo(fx - 3, y - h * 0.2, fx, y - h);
    ctx.quadraticCurveTo(fx + 3, y - h * 0.2, fx + 3.6, y + 5);
    ctx.closePath();
    ctx.fillStyle = i === 0 ? '#ffe08a' : '#ff9b2e';
    ctx.fill();
  }
  void flick;
}

function drawThreat(ctx, x, y, pct) {
  hexPolygon(ctx, x, y, BOARD.size - 4);
  ctx.setLineDash([2, 3]);
  ctx.strokeStyle = pct >= 70 ? COLORS.danger : COLORS.aim;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.setLineDash([]);
  if (pct >= 45) label(ctx, `${pct}%`, x, y + BOARD.size - 7, { color: pct >= 70 ? COLORS.danger : COLORS.aim, size: 9, align: 'center', weight: 700 });
}

function drawCabin(ctx, x, y, burned) {
  const w = 15;
  const h = 10;
  ctx.fillStyle = burned ? '#3a2f2a' : '#e9dfc4';
  ctx.fillRect(x - w / 2, y - h / 2 + 3, w, h);
  ctx.beginPath();
  ctx.moveTo(x - w / 2 - 2, y - h / 2 + 4);
  ctx.lineTo(x, y - h / 2 - 5);
  ctx.lineTo(x + w / 2 + 2, y - h / 2 + 4);
  ctx.closePath();
  ctx.fillStyle = burned ? '#2a221e' : '#c96a3c';
  ctx.fill();
  ctx.fillStyle = burned ? '#1c1714' : '#7a6a4a';
  ctx.fillRect(x - 2.5, y + 1, 5, 6);
}

function drawCrew(ctx, x, y, unit, selected, done) {
  const size = 11;
  ctx.save();
  if (done) ctx.globalAlpha = 0.55;

  // Ground shadow keeps the token off the board.
  ctx.beginPath();
  ctx.ellipse(x, y + size + 2, size * 0.7, 2.8, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fill();

  // Class ring: the unit's colour, white when selected.
  ctx.beginPath();
  ctx.arc(x, y, size + 3.5, 0, Math.PI * 2);
  ctx.strokeStyle = selected ? '#ffffff' : `${unit.color}99`;
  ctx.lineWidth = selected ? 2.5 : 1.5;
  ctx.stroke();

  ctx.beginPath();
  if (unit.shape === 'diamond') {
    ctx.moveTo(x, y - size);
    ctx.lineTo(x + size, y);
    ctx.lineTo(x, y + size);
    ctx.lineTo(x - size, y);
  } else if (unit.shape === 'triangle') {
    ctx.moveTo(x, y - size - 1);
    ctx.lineTo(x + size, y + size);
    ctx.lineTo(x - size, y + size);
  } else if (unit.shape === 'square') {
    ctx.rect(x - size + 1, y - size + 1, size * 2 - 2, size * 2 - 2);
  } else {
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (60 * i - 90);
      const px2 = x + size * Math.cos(a);
      const py2 = y + size * Math.sin(a);
      if (i === 0) ctx.moveTo(px2, py2);
      else ctx.lineTo(px2, py2);
    }
    ctx.closePath();
  }
  ctx.closePath();
  ctx.fillStyle = unit.color;
  ctx.fill();
  ctx.strokeStyle = '#0f1a24';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  label(ctx, unit.name[0], x, y + 1, { color: '#0b1520', size: 10, weight: 800, align: 'center', baseline: 'middle' });

  // HP pips
  const pips = unit.maxHp;
  for (let i = 0; i < pips; i++) {
    ctx.fillStyle = i < unit.hp ? COLORS.good : '#3d2a2a';
    ctx.fillRect(x - pips * 1.5 + i * 3, y + size + 5, 2, 3);
  }
  ctx.restore();
}

function drawBoard(ctx, state, ui, time) {
  const threat = ui.showThreat ? frontPreview(state) : new Map();
  const targets = ui.targets;

  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const p = px(state, c, r);
      const k = key(c, r);
      const type = state.terrain[k];
      const terrain = TERRAIN[type];
      drawHexBase(ctx, p.x, p.y, terrain, type, c, r);

      if (state.burned.has(k)) drawBurned(ctx, p.x, p.y);
      if (ui.moveHexes?.has(k)) {
        hexPolygon(ctx, p.x, p.y, BOARD.size - 2);
        ctx.fillStyle = 'rgba(90,167,255,0.22)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(120,190,255,0.6)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      if (targets?.has(k)) {
        hexPolygon(ctx, p.x, p.y, BOARD.size - 2);
        ctx.fillStyle = 'rgba(255,176,58,0.16)';
        ctx.fill();
        ctx.strokeStyle = COLORS.aim;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      if (threat.has(k) && !ui.moveHexes?.has(k)) drawThreat(ctx, p.x, p.y, Math.round(threat.get(k) * 100));
      if (state.wet.has(k)) drawWet(ctx, p.x, p.y);
      if (state.cut.has(k)) drawCut(ctx, p.x, p.y);
    }
  }

  // Cabins sit on the ridge line.
  for (const cabin of state.cabins) {
    const p = px(state, cabin.c, cabin.r);
    drawCabin(ctx, p.x, p.y - 2, cabin.burned);
  }

  // Fire on top of the ground, under the crew.
  let i = 0;
  for (const b of state.burning) {
    const p = px(state, b.c, b.r);
    drawBurning(ctx, p.x, p.y, time, i++ * 1.7);
  }

  for (const u of state.crew) {
    if (!u.alive) continue;
    const p = px(state, u.c, u.r);
    drawCrew(ctx, p.x, p.y, u, ui.selected === u.id, u.acted && u.moveLeft === 0);
  }

  // Hover cursor
  if (ui.hover) {
    const p = px(state, ui.hover.c, ui.hover.r);
    hexPolygon(ctx, p.x, p.y, BOARD.size - 1);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

}

// ---- HUD -------------------------------------------------------------------

function drawHeader(ctx, state) {
  ctx.fillStyle = '#0e1510';
  ctx.fillRect(0, 0, BOARD.width, 76);
  ctx.fillStyle = '#1d2a20';
  ctx.fillRect(0, 74, BOARD.width, 2);

  label(ctx, 'FIREBREAK CREW', 24, 34, { color: COLORS.text, size: 24, weight: 800 });
  label(ctx, 'Containment tactics · Hillside sector 7', 24, 56, { color: COLORS.dim, size: 12, weight: 500 });

  const x0 = 470;
  const stats = [
    ['ROUND', `${Math.min(state.round, BOARD.rounds)} / ${BOARD.rounds}`],
    ['WIND', windLabel(state.wind)],
    ['FRONT', `${frontSize(state)} hexes`],
    ['CABINS', `${cabinsSaved(state)} / ${state.cabins.length}`],
    ['BURNED', `${burnedCount(state)} / ${state.cols * state.rows}`],
    ['SCORE', `${score(state)}`],
  ];
  let x = x0;
  for (const [k, v] of stats) {
    label(ctx, k, x, 32, { color: COLORS.faint, size: 10, weight: 700 });
    label(ctx, v, x, 54, { color: k === 'FRONT' ? '#ffb03a' : COLORS.text, size: 17, weight: 700, mono: true });
    let advance = Math.max(86, ctx.measureText(k).width + 70);
    if (k === 'WIND') {
      drawWindArrow(ctx, x + ctx.measureText(v).width + 12, 48, state.wind.dir);
      advance += 24;
    }
    x += advance;
  }
}

// A compass arrow pointing the way the wind blows, beside the wind figure.
function drawWindArrow(ctx, x, y, dir) {
  const v = WIND.vectors[dir];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(v[1], v[0]));
  ctx.strokeStyle = '#8fd0ff';
  ctx.fillStyle = '#8fd0ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-8, 0);
  ctx.lineTo(6, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(4, -4.5);
  ctx.lineTo(4, 4.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawRibbon(ctx, state, ui, regions) {
  const y = SIDE.y;
  panel(ctx, SIDE.x, y, SIDE.w, 96);
  label(ctx, 'TURN ORDER', SIDE.x + 14, y + 22, { color: COLORS.faint, size: 10, weight: 800 });
  label(ctx, roundLabel(state), SIDE.x + SIDE.w - 14, y + 22, { color: COLORS.dim, size: 11, weight: 700, align: 'right' });

  const order = initiativeOrder(state);
  let x = SIDE.x + 14;
  for (const item of order) {
    const w = item.kind === 'fire' ? 96 : 84;
    const done = item.kind === 'unit' && state.crew.find((u) => u.id === item.id)?.acted && state.crew.find((u) => u.id === item.id)?.moveLeft === 0;
    const id = item.kind === 'fire' ? 'front' : `unit:${item.id}`;
    regions.push({ id, x, y: y + 34, w, h: 50 });
    const hot = ui.hotHover === id;
    ctx.fillStyle = hot ? '#33423a' : item.kind === 'fire' ? 'rgba(255,122,30,0.16)' : done ? '#1b241d' : '#243026';
    ctx.beginPath();
    ctx.roundRect(x, y + 34, w, 50, 6);
    ctx.fill();
    ctx.strokeStyle = hot || ui.selected === item.id ? '#ffffff' : done ? '#2a342c' : item.color;
    ctx.lineWidth = hot || ui.selected === item.id ? 2 : 1;
    ctx.stroke();
    ctx.fillStyle = done ? '#5b675e' : item.color;
    ctx.beginPath();
    ctx.arc(x + 18, y + 59, 8, 0, Math.PI * 2);
    ctx.fill();
    label(ctx, item.kind === 'fire' ? 'F' : item.name[0], x + 18, y + 60, { color: '#0b1520', size: 10, weight: 800, align: 'center', baseline: 'middle' });
    label(ctx, item.name, x + 32, y + 56, { color: done ? '#5b675e' : COLORS.text, size: 11, weight: 700 });
    label(ctx, item.kind === 'fire' ? 'spreads' : done ? 'done' : 'ready', x + 32, y + 70, { color: done ? '#5b675e' : COLORS.dim, size: 10, weight: 500 });
    x += w + 6;
  }
}

function drawUnitCard(ctx, state, ui) {
  const y = 200;
  panel(ctx, SIDE.x, y, SIDE.w, 150);
  const unit = state.crew.find((u) => u.id === ui.selected);
  if (!unit) {
    label(ctx, 'Select a crew member', SIDE.x + 16, y + 30, { color: COLORS.text, size: 16, weight: 700 });
    label(ctx, 'Click a chip in the turn order, or press 1-4.', SIDE.x + 16, y + 54, { color: COLORS.dim, size: 12, weight: 500 });
    return;
  }
  const def = CREW.find((d) => d.id === unit.id);
  label(ctx, unit.name, SIDE.x + 16, y + 30, { color: unit.color, size: 20, weight: 800 });
  label(ctx, def.role.toUpperCase(), SIDE.x + 16, y + 50, { color: COLORS.dim, size: 11, weight: 700 });
  chip(ctx, `HP ${unit.hp}/${unit.maxHp}`, SIDE.x + 16, y + 62, { fill: '#22302a', color: COLORS.good });
  chip(ctx, `MOVE ${unit.moveLeft}/${def.move}`, SIDE.x + 108, y + 62, { fill: '#223030', color: '#8fd0ff' });
  chip(ctx, unit.acted ? 'ACTED' : 'READY', SIDE.x + 224, y + 62, { fill: unit.acted ? '#2a2323' : '#23352a', color: unit.acted ? '#c99090' : '#8fe0a0' });

  label(ctx, def.abilityName, SIDE.x + 16, y + 102, { color: '#ffce8a', size: 12, weight: 800 });
  wrapText(ctx, def.desc, SIDE.x + 16, y + 118, SIDE.w - 32, 15, { color: COLORS.dim, size: 12, weight: 500 });
}

function wrapText(ctx, text, x, y, maxW, lineH, opts) {
  ctx.font = `${opts.weight ?? 500} ${opts.size ?? 12}px ${FONT}`;
  ctx.fillStyle = opts.color ?? COLORS.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const words = text.split(' ');
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y);
      y += lineH;
      line = w;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, y);
  return y + lineH;
}

function drawPreview(ctx, state, ui, preview) {
  const y = 362;
  panel(ctx, SIDE.x, y, SIDE.w, 158);
  label(ctx, 'PREVIEW', SIDE.x + 14, y + 22, { color: COLORS.faint, size: 10, weight: 800 });

  if (!preview) {
    label(ctx, 'Hover a hex to see its odds.', SIDE.x + 14, y + 48, { color: COLORS.dim, size: 13, weight: 500 });
    label(ctx, 'Percent = chance the front ignites it next round.', SIDE.x + 14, y + 70, { color: COLORS.faint, size: 11, weight: 500 });
    return;
  }
  label(ctx, preview.title, SIDE.x + 14, y + 48, { color: COLORS.text, size: 15, weight: 700 });
  let ly = y + 74;
  for (const line of preview.lines) {
    label(ctx, '·', SIDE.x + 14, ly, { color: COLORS.aim, size: 13, weight: 800 });
    label(ctx, line, SIDE.x + 26, ly, { color: COLORS.dim, size: 12, weight: 500 });
    ly += 20;
  }
}

function drawFrontPanel(ctx, state, ui) {
  const y = 532;
  panel(ctx, SIDE.x, y, SIDE.w, 110);
  label(ctx, 'FRONT', SIDE.x + 14, y + 22, { color: COLORS.faint, size: 10, weight: 800 });

  const rows = [
    ['Burning now', `${frontSize(state)} hexes`, '#ff9b2e'],
    ['Cabins saved', `${cabinsSaved(state)} of ${state.cabins.length}`, COLORS.good],
    ['Ground burned', `${burnedCount(state)} of ${state.cols * state.rows}`, '#c9906a'],
    ['Crew standing', `${state.crew.filter((u) => u.alive).length} of 4`, '#8fd0ff'],
  ];
  let ry = y + 46;
  for (const [k, v, color] of rows) {
    label(ctx, k, SIDE.x + 14, ry, { color: COLORS.dim, size: 12, weight: 500 });
    label(ctx, v, SIDE.x + SIDE.w - 14, ry, { color, size: 12, weight: 700, align: 'right', mono: true });
    ry += 16;
  }
}

function drawControls(ctx, state, ui, regions) {
  const y = 654;
  panel(ctx, SIDE.x, y, SIDE.w, 138, { fill: '#161f18' });
  label(ctx, 'CONTROLS', SIDE.x + 14, y + 22, { color: COLORS.faint, size: 10, weight: 800 });
  const lines = [
    ['Click hex', 'move selected crew'],
    ['E', 'aim ability, click target'],
    ['1-4', 'select crew member'],
    ['Space', 'end crew phase'],
  ];
  let ly = y + 46;
  for (const [k, v] of lines) {
    chip(ctx, k, SIDE.x + 14, ly - 12, { h: 18, fill: '#243026', color: '#d8e2cf', size: 10 });
    label(ctx, v, SIDE.x + 100, ly, { color: COLORS.dim, size: 11, weight: 500 });
    ly += 22;
  }
  // End round button
  const bx = SIDE.x + 300;
  const by = y + 92;
  regions.push({ id: 'endRound', x: bx, y: by, w: 200, h: 34 });
  const hot = ui.hotHover === 'endRound';
  ctx.fillStyle = hot ? '#95501c' : '#7a3d14';
  ctx.beginPath();
  ctx.roundRect(bx, by, 200, 34, 7);
  ctx.fill();
  ctx.strokeStyle = hot ? '#ffd08a' : '#ff9b2e';
  ctx.stroke();
  label(ctx, 'END ROUND  ▶', bx + 100, by + 22, { color: '#ffe0b8', size: 13, weight: 800, align: 'center' });
}

function drawLedger(ctx, state) {
  panel(ctx, BOTTOM.x, BOTTOM.y, BOTTOM.w, BOTTOM.h);
  label(ctx, 'FIRE LEDGER', BOTTOM.x + 14, BOTTOM.y + 24, { color: COLORS.text, size: 14, weight: 800 });
  label(ctx, ledgerSummary(state.ledger), BOTTOM.x + BOTTOM.w - 14, BOTTOM.y + 24, { color: COLORS.dim, size: 12, weight: 600, align: 'right', mono: true });

  label(ctx, 'LAST ATTEMPTS', BOTTOM.x + 14, BOTTOM.y + 50, { color: COLORS.faint, size: 10, weight: 800 });
  const attempts = lastAttempts(state.ledger, 6);
  let y = BOTTOM.y + 74;
  if (attempts.length === 0) {
    label(ctx, 'No spread attempted yet.', BOTTOM.x + 14, y, { color: COLORS.faint, size: 12, weight: 500 });
  }
  for (const a of attempts) {
    const col = a.outcome === 'spread' ? '#ff9b2e' : a.outcome === 'held' ? '#8fd0ff' : '#b8c4ad';
    chip(ctx, a.outcome.toUpperCase(), BOTTOM.x + 14, y - 12, {
      h: 18, size: 9, fill: a.outcome === 'spread' ? '#3a2412' : a.outcome === 'held' ? '#1d2c36' : '#242a20', color: col,
    });
    label(ctx, `hex ${a.c},${a.r}`, BOTTOM.x + 100, y, { color: COLORS.text, size: 11, weight: 700, mono: true });
    label(ctx, `${a.pct}%`, BOTTOM.x + 168, y, { color: col, size: 11, weight: 700, mono: true });
    label(ctx, a.reason, BOTTOM.x + 208, y, { color: COLORS.dim, size: 11, weight: 500 });
    label(ctx, `r${a.round}`, BOTTOM.x + 352, y, { color: COLORS.faint, size: 10, weight: 500, align: 'right' });
    y += 24;
  }

  // Per-round bars: spread (orange), held (blue), blocked (pale) per round.
  const chartX = BOTTOM.x + 420;
  const chartTop = BOTTOM.y + 50;
  const chartH = 110;
  label(ctx, 'PER ROUND', chartX, BOTTOM.y + 50, { color: COLORS.faint, size: 10, weight: 800 });
  const rounds = state.ledger.rounds.slice(-8);
  const maxTotal = Math.max(1, ...rounds.map((rr) => rr.attempts.length));
  rounds.forEach((rr, i) => {
    const bx = chartX + i * 30;
    const total = rr.attempts.length;
    const full = (total / maxTotal) * chartH;
    let by = chartTop + chartH + 8 - full;
    for (const [n, color] of [[rr.spread, '#ff9b2e'], [rr.held, '#5aa7d6'], [rr.blocked, '#8c9a82']]) {
      const h = total ? (n / total) * full : 0;
      ctx.fillStyle = color;
      ctx.fillRect(bx, by, 18, Math.max(0, h));
      by += h;
    }
    label(ctx, `${rr.round}`, bx + 9, chartTop + chartH + 22, { color: COLORS.faint, size: 9, weight: 600, align: 'center' });
  });
  label(ctx, 'spread / held / blocked', chartX, chartTop + chartH + 38, { color: COLORS.faint, size: 10, weight: 500 });

  // The exact proof: the books balance or they do not, and the line says which.
  const proved = auditSummary(state);
  label(ctx, proved, BOTTOM.x + 14, BOTTOM.y + BOTTOM.h - 12, { color: proved.startsWith('LEDGER PROVED') ? COLORS.good : COLORS.danger, size: 10, weight: 700, mono: true });
}

function drawOverlay(ctx, state) {
  if (!state.outcome) return;
  ctx.fillStyle = 'rgba(8,12,9,0.78)';
  ctx.fillRect(0, 0, BOARD.width, BOARD.height);
  const win = state.outcome === 'contained';
  const title = win ? 'FRONT CONTAINED' : state.outcome === 'ridge lost' ? 'RIDGE LOST' : state.outcome === 'crew lost' ? 'CREW LOST' : 'TIME UP';
  label(ctx, title, BOARD.width / 2, 300, { color: win ? COLORS.good : '#ff9b2e', size: 44, weight: 800, align: 'center' });
  label(ctx, `Score ${score(state)} · ${cabinsSaved(state)} of ${state.cabins.length} cabins saved · ${burnedCount(state)} hexes burned`, BOARD.width / 2, 340, {
    color: COLORS.text, size: 16, weight: 600, align: 'center',
  });
  label(ctx, auditSummary(state), BOARD.width / 2, 368, { color: auditSummary(state).startsWith('LEDGER PROVED') ? COLORS.good : COLORS.danger, size: 12, weight: 600, align: 'center', mono: true });
  label(ctx, 'Press R for a new hillside', BOARD.width / 2, 400, { color: COLORS.dim, size: 14, weight: 500, align: 'center' });
}

export function buildView(state, ui, time) {
  const unit = state.crew.find((u) => u.id === ui.selected);
  const moveHexes = new Set();
  if (unit && unit.alive && !unit.acted && ui.mode !== 'aim') {
    for (const h of moveRange(state, unit).hexes) moveHexes.add(key(h.c, h.r));
  }
  const targets = new Set();
  if (unit && unit.alive && ui.mode === 'aim') {
    for (const t of actionTargets(state, unit)) targets.add(key(t.c, t.r));
  }
  return { state, ui, moveHexes, targets, showThreat: ui.showThreat, selected: ui.selected, hover: ui.hover, preview: ui.preview };
}

// A short line after an order: what landed, or why nothing did.
function drawToast(ctx, ui, time) {
  const toast = ui.toast;
  if (!toast) return;
  const fade = Math.max(0, Math.min(1, (toast.until - time) / 500));
  if (fade <= 0) return;
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.font = `700 12px ${FONT}`;
  const w = ctx.measureText(toast.text).width + 28;
  const x = ORIGIN.x + 349 - w / 2;
  const y = ORIGIN.y + 6;
  panel(ctx, x, y, w, 26, { fill: 'rgba(14,20,15,0.92)', edge: toast.color ?? '#3d4d3f', radius: 13 });
  label(ctx, toast.text, x + 14, y + 17, { color: toast.color ?? COLORS.text, size: 12, weight: 700 });
  ctx.restore();
}

export function drawGame(ctx, view, time) {
  const { state, ui } = view;
  ctx.clearRect(0, 0, BOARD.width, BOARD.height);
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, BOARD.width, BOARD.height);

  drawBoard(ctx, state, view, time);
  drawHeader(ctx, state);
  const regions = [];
  drawRibbon(ctx, state, ui, regions);
  drawUnitCard(ctx, state, ui);
  drawPreview(ctx, state, ui, view.preview);
  drawFrontPanel(ctx, state, ui);
  drawControls(ctx, state, ui, regions);
  drawLedger(ctx, state);
  drawOverlay(ctx, state);
  drawToast(ctx, ui, time);
  // Hit regions are rebuilt every frame, so the pointer always matches what is drawn.
  ui.regions = regions;
}

export { wrapText, ORIGIN };
