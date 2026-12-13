// Hex geometry for the hillside: odd-r offset coordinates, pointy-top hexes.
// Every board position is {c, r}; neighbours, distance, pixels and directions live here.
import { BOARD } from './config.js';

const NEIGHBOURS_EVEN = [[-1, -1], [0, -1], [-1, 0], [1, 0], [-1, 1], [0, 1]];
const NEIGHBOURS_ODD = [[0, -1], [1, -1], [-1, 0], [1, 0], [0, 1], [1, 1]];

export function inBounds(c, r) {
  return c >= 0 && r >= 0 && c < BOARD.cols && r < BOARD.rows;
}

export function neighbours(c, r) {
  const list = r & 1 ? NEIGHBOURS_ODD : NEIGHBOURS_EVEN;
  return list
    .map(([dc, dr]) => ({ c: c + dc, r: r + dr }))
    .filter((h) => inBounds(h.c, h.r));
}

export function toCube(c, r) {
  const x = c - (r - (r & 1)) / 2;
  return { x, y: -x - r, z: r };
}

export function distance(a, b) {
  const p = toCube(a.c, a.r);
  const q = toCube(b.c, b.r);
  return Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y), Math.abs(p.z - q.z));
}

export function key(c, r) {
  return r * BOARD.cols + c;
}

// Pixel centre of a hex, relative to the board's top-left corner.
export function centre(c, r) {
  const w = Math.sqrt(3) * BOARD.size;
  return { x: w * (c + 0.5 * (r & 1)) + w / 2, y: 1.5 * BOARD.size * r + BOARD.size };
}

function cubeRound(x, y, z) {
  let rx = Math.round(x);
  let ry = Math.round(y);
  let rz = Math.round(z);
  const dx = Math.abs(rx - x);
  const dy = Math.abs(ry - y);
  const dz = Math.abs(rz - z);
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (dy > dz) ry = -rx - rz;
  else rz = -rx - ry;
  return { x: rx, y: ry, z: rz };
}

export function fromPixel(px, py) {
  const w = Math.sqrt(3) * BOARD.size;
  const x = px - w / 2;
  const y = py - BOARD.size;
  const q = ((Math.sqrt(3) / 3) * x - y / 3) / BOARD.size;
  const r = ((2 / 3) * y) / BOARD.size;
  // Axial (q, r) is cube (q, -q-r, r): the row is z, not -q-r.
  const cube = cubeRound(q, -q - r, r);
  return { c: cube.x + (cube.z - (cube.z & 1)) / 2, r: cube.z };
}

// Unit vector from hex a to hex b, in board pixels.
export function directionBetween(a, b) {
  const p = centre(a.c, a.r);
  const q = centre(b.c, b.r);
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

// The neighbour of `target` that continues the line from `origin` through it.
export function beyond(origin, target) {
  const dir = directionBetween(origin, target);
  let best = null;
  let bestDot = -Infinity;
  for (const n of neighbours(target.c, target.r)) {
    if (n.c === origin.c && n.r === origin.r) continue;
    const v = directionBetween(target, n);
    const dot = v.x * dir.x + v.y * dir.y;
    if (dot > bestDot) {
      bestDot = dot;
      best = n;
    }
  }
  return best;
}

export function hexPolygon(ctx, cx, cy, size) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    const x = cx + size * Math.cos(angle);
    const y = cy + size * Math.sin(angle);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}
