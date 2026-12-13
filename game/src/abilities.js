// Crew abilities: what each of the four crew members can do to the hillside,
// and the movement rules that carry them there.
import { CREW, TERRAIN } from './config.js';
import { key, neighbours, inBounds, distance, beyond } from './grid.js';

export function unitById(state, id) {
  return state.crew.find((u) => u.id === id);
}

export function unitAt(state, c, r) {
  return state.crew.find((u) => u.alive && u.c === c && u.r === r) ?? null;
}

export function passable(state, c, r) {
  if (!inBounds(c, r)) return false;
  const t = state.terrain[key(c, r)];
  if (t === 'rock' || t === 'creek') return false;
  if (state.burningSet.has(key(c, r))) return false;
  return true;
}

// Dijkstra-lite: every hex the unit can reach with its remaining move, with cost.
export function moveRange(state, unit) {
  const max = unit.moveLeft;
  const budget = max + (state.scoutBoostRound === state.round ? 1 : 0);
  const best = new Map([[key(unit.c, unit.r), 0]]);
  const out = [];
  const queue = [{ c: unit.c, r: unit.r, cost: 0 }];
  while (queue.length) {
    const cur = queue.shift();
    for (const n of neighbours(cur.c, cur.r)) {
      if (!passable(state, n.c, n.r)) continue;
      if (unitAt(state, n.c, n.r)) continue;
      const cost = cur.cost + 1;
      if (cost > budget) continue;
      const k = key(n.c, n.r);
      if (best.has(k) && best.get(k) <= cost) continue;
      best.set(k, cost);
      out.push({ c: n.c, r: n.r, cost });
      queue.push({ ...n, cost });
    }
  }
  return { hexes: out, budget };
}

export function moveUnit(state, unit, c, r) {
  const { hexes } = moveRange(state, unit);
  const target = hexes.find((h) => h.c === c && h.r === r);
  if (!target) return false;
  unit.c = c;
  unit.r = r;
  unit.moveLeft = Math.max(0, unit.moveLeft - target.cost);
  return true;
}

// Where the unit's current action can be aimed.
export function actionTargets(state, unit) {
  const def = CREW.find((d) => d.id === unit.id);
  const range = def.range;
  if (def.ability === 'readWind') return [{ c: unit.c, r: unit.r }];
  const out = [];
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      if (distance({ c, r }, unit) <= range && inBounds(c, r)) out.push({ c, r });
    }
  }
  return out;
}

export function targetValid(state, unit, action, c, r) {
  if (!inBounds(c, r)) return false;
  if (action === 'readWind') return true;
  const d = distance({ c, r }, unit);
  const def = CREW.find((x) => x.id === unit.id);
  if (d > def.range) return false;
  if (action === 'wet') {
    const t = TERRAIN[state.terrain[key(c, r)]];
    if (t.fuel <= 0 && !state.burningSet.has(key(c, r))) return false;
    return !state.wet.has(key(c, r));
  }
  if (action === 'cut' || action === 'dig') {
    const t = TERRAIN[state.terrain[key(c, r)]];
    if (t.fuel <= 0) return false;
    return !state.cut.has(key(c, r));
  }
  return false;
}

export function applyAction(state, unit, action, c, r) {
  if (!targetValid(state, unit, action, c, r)) return { ok: false };
  const def = CREW.find((d) => d.id === unit.id);
  if (action === 'readWind') {
    state.scoutBoostRound = state.round;
    state.windRevealed = true;
    return { ok: true, label: 'WIND READ', detail: `Next: ${state.wind.nextDir} ${state.wind.nextSpeed} km/h` };
  }
  if (action === 'wet') {
    state.wet.set(key(c, r), 2);
    const burning = state.burning.find((b) => b.c === c && b.r === r);
    if (burning) burning.left = Math.max(1, burning.left - 1);
    return { ok: true, label: 'WET', detail: `Wet down ${c},${r}` };
  }
  if (action === 'cut') {
    state.cut.add(key(c, r));
    return { ok: true, label: 'CUT', detail: `Line cut at ${c},${r}` };
  }
  if (action === 'dig') {
    const cells = [{ c, r }];
    const second = beyond(unit, { c, r });
    if (second && TERRAIN[state.terrain[key(second.c, second.r)]].fuel > 0) cells.push(second);
    for (const cell of cells) state.cut.add(key(cell.c, cell.r));
    return { ok: true, label: 'DIG', detail: `Line dug ${cells.length} hex${cells.length > 1 ? 'es' : ''}` };
  }
  return { ok: false, label: def.abilityName, detail: 'No effect' };
}

export function crewDef(id) {
  return CREW.find((d) => d.id === id);
}
