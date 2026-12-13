// Hillside generator: fills the hex board from a seed with a ridge of cabins at
// the top, a creek and a dirt road, timber and brush, then places the fire's
// ignition edge and the crew's starting camp.
import { BOARD } from './config.js';
import { inBounds, key, neighbours } from './grid.js';
import { pick, range } from './random.js';

function blob(terrain, rng, type, radius, count) {
  for (let n = 0; n < count; n++) {
    const c = range(rng, 1, BOARD.cols - 2);
    const r = range(rng, 2, BOARD.rows - 2);
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        if (!inBounds(c + dc, r + dr)) continue;
        const d = Math.abs(dc) + Math.abs(dr) * 0.8;
        if (d > radius) continue;
        terrain[key(c + dc, r + dr)] = type;
      }
    }
  }
}

function wigglyPath(terrain, rng, from, to, type, width) {
  let { c, r } = from;
  for (let step = 0; step < 200 && (c !== to.c || r !== to.r); step++) {
    for (let w = 0; w < width; w++) {
      if (inBounds(c + w, r)) terrain[key(c + w, r)] = type;
    }
    if (rng() < 0.55 && r !== to.r) r += Math.sign(to.r - r);
    else if (c !== to.c) c += Math.sign(to.c - c);
    else if (r !== to.r) r += Math.sign(to.r - r);
    c = Math.max(0, Math.min(BOARD.cols - 1, c));
    r = Math.max(0, Math.min(BOARD.rows - 1, r));
  }
}

export function generateMap(seed, rng) {
  const terrain = new Array(BOARD.cols * BOARD.rows).fill('grass');

  blob(terrain, rng, 'brush', 2, range(rng, 5, 7));
  blob(terrain, rng, 'timber', 2, range(rng, 4, 6));
  blob(terrain, rng, 'rock', 1, range(rng, 2, 3));

  // The creek wanders across the hillside; fire cannot cross it.
  const creekRow = range(rng, 5, 7);
  let row = creekRow;
  for (let c = 0; c < BOARD.cols; c++) {
    if (rng() < 0.3) row = Math.max(3, Math.min(BOARD.rows - 3, row + (rng() < 0.5 ? -1 : 1)));
    if (inBounds(c, row)) terrain[key(c, row)] = 'creek';
    if (rng() < 0.25 && inBounds(c, row + 1)) terrain[key(c, row + 1)] = 'creek';
  }

  // A dirt road climbs from the camp to the ridge.
  const roadC = range(rng, 4, BOARD.cols - 5);
  wigglyPath(terrain, rng, { c: roadC, r: BOARD.rows - 1 }, { c: range(rng, 3, BOARD.cols - 4), r: 2 }, 'road', 1);

  // The ridge: the flame's goal. Cabins stand along it.
  for (let c = 0; c < BOARD.cols; c++) {
    terrain[key(c, 0)] = 'ridge';
    terrain[key(c, 1)] = 'ridge';
  }

  const cabins = [];
  const cabinCols = [1, 2, 4, 5, 7, 8, 10, 11, 12, 13];
  for (const c of cabinCols) {
    cabins.push({ c, r: 1 });
    terrain[key(c, 1)] = 'ridge';
  }

  // Ignition edge along the south side of the hillside.
  const ignitions = [];
  const used = new Set();
  while (ignitions.length < 3) {
    const c = range(rng, 1, BOARD.cols - 2);
    const r = range(rng, BOARD.rows - 2, BOARD.rows - 1);
    const k = key(c, r);
    if (used.has(k)) continue;
    used.add(k);
    ignitions.push({ c, r });
  }

  // Crew camp: passable ground in the lower half, spread across the road.
  const crewStart = [];
  let tries = 0;
  while (crewStart.length < 4 && tries++ < 200) {
    const c = range(rng, 2, BOARD.cols - 3);
    const r = range(rng, BOARD.rows - 5, BOARD.rows - 3);
    const t = terrain[key(c, r)];
    if (t === 'creek' || t === 'rock' || ignitions.some((i) => i.c === c && i.r === r)) continue;
    if (crewStart.some((s) => s.c === c && s.r === r)) continue;
    crewStart.push({ c, r });
  }
  while (crewStart.length < 4) crewStart.push({ c: Math.floor(BOARD.cols / 2), r: BOARD.rows - 3 });

  return { terrain, cabins, ignitions, crewStart };
}

// A neighbour set the fire could reach from a hex (used by the preview).
export function dryNeighbours(terrain, c, r) {
  return neighbours(c, r).filter((n) => terrain[key(n.c, n.r)] !== 'creek' && terrain[key(n.c, n.r)] !== 'rock');
}

export { pick };
