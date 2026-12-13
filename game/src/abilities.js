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

// Why the order has no effect here, in the player's words; null when it does.
export function invalidReason(state, unit, action, c, r) {
  if (!inBounds(c, r)) return 'Outside the hillside';
  if (action === 'readWind') return null;
  const def = CREW.find((x) => x.id === unit.id);
  if (distance({ c, r }, unit) > def.range) return `Out of range (${def.range} hex${def.range === 1 ? '' : 'es'})`;
  const k = key(c, r);
  const t = TERRAIN[state.terrain[k]];
  if (action === 'wet') {
    if (state.wet.has(k)) return 'Already wet';
    if (t.fuel <= 0 && !state.burningSet.has(k)) return 'Nothing to wet here';
    return null;
  }
  if (action === 'cut' || action === 'dig') {
    if (state.cut.has(k)) return 'Already cut';
    if (t.fuel <= 0) return 'Bare ground: no fuel to cut';
    return null;
  }
  return 'No effect';
}

export function targetValid(state, unit, action, c, r) {
  return invalidReason(state, unit, action, c, r) === null;
}

export function applyAction(state, unit, action, c, r) {
  const invalid = invalidReason(state, unit, action, c, r);
  if (invalid) return { ok: false, why: invalid };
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
