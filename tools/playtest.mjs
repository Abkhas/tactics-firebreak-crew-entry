// Headless balance check: plays FIREBREAK CREW with a simple bot over many
// seeds and prints how often the crew contains the front or saves the ridge.
import { createGame, endCrewPhase, tryAction, tryMove, score, burnedCount, frontSize, cabinsSaved } from '../game/src/sim.js';
import { auditLedger } from '../game/src/ledger.js';
import { distance, key } from '../game/src/grid.js';
import { CREW } from '../game/src/config.js';
import { moveRange } from '../game/src/abilities.js';

function botTurn(state) {
  for (const unit of state.crew) {
    if (!unit.alive || unit.acted) continue;
    const def = CREW.find((d) => d.id === unit.id);
    // Prefer to act next to the front.
    let best = null;
    const { hexes } = moveRange(state, unit);
    const burning = state.burning;
    for (const h of hexes) {
      const d = burning.length ? Math.min(...burning.map((b) => distance(h, b))) : 99;
      if (!best || d < best.d) best = { ...h, d };
    }
    if (best && best.d < (burning.length ? Math.min(...burning.map((b) => distance(unit, b))) : 99)) {
      tryMove(state, unit.id, best.c, best.r);
    }
    // Aim at the nearest burning hex or just ahead of it.
    const targets = [];
    for (const b of state.burning) {
      for (let dr = -def.range; dr <= def.range; dr++) {
        for (let dc = -def.range; dc <= def.range; dc++) {
          const t = { c: b.c + dc, r: b.r + dr };
          if (t.c < 0 || t.r < 0 || t.c >= state.cols || t.r >= state.rows) continue;
          if (distance(t, unit) <= def.range) targets.push({ ...t, d: distance(t, b) });
        }
      }
    }
    targets.sort((a, b) => a.d - b.d);
    let acted = false;
    for (const t of targets) {
      if (tryAction(state, unit.id, def.ability, t.c, t.r).ok) { acted = true; break; }
    }
    if (!acted && def.ability !== 'readWind') {
      for (const b of state.burning) {
        if (tryAction(state, unit.id, def.ability, b.c, b.r).ok) break;
      }
    }
  }
  endCrewPhase(state);
}

const SEEDS = 120;
const stats = {};
let proved = 0;
const unproved = [];
for (let seed = 1; seed <= SEEDS; seed++) {
  const state = createGame(seed);
  let guard = 0;
  let exact = true;
  while (!state.outcome && guard++ < 40) {
    botTurn(state);
    if (!auditLedger(state).ok) { exact = false; break; }
  }
  if (!state.outcome && !auditLedger(state).ok) exact = false;
  if (exact) proved += 1;
  else unproved.push(seed);
  const out = state.outcome ?? 'running';
  stats[out] = (stats[out] ?? 0) + 1;
  if (seed <= 8) {
    console.log(`seed ${seed}: ${out} after round ${state.round}, burned ${burnedCount(state)}, front ${frontSize(state)}, cabins ${cabinsSaved(state)}/${state.cabins.length}, score ${score(state)}, ledger ${state.ledger.spread}/${state.ledger.held}/${state.ledger.blocked}`);
  }
}
console.log(stats);
console.log(`ledger proved ${proved}/${SEEDS}${unproved.length ? ` (unproved: ${unproved.join(', ')})` : ''}`);
