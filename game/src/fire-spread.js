// Fire spread: one round of the front moving, hex by hex, with every attempt
// recorded in the ledger so the player can see why a hex caught or held.
import { SPREAD, TERRAIN } from './config.js';
import { directionBetween, key, neighbours } from './grid.js';
import { alignment } from './wind.js';

// Chance a fire on `from` ignites `to` this round.
export function ignitionChance(state, from, to) {
  const target = state.terrain[key(to.c, to.r)];
  const t = TERRAIN[target];
  if (t.fuel <= 0) return { chance: 0, reason: t.moisture > 0 ? 'wet' : 'bare' };
  if (state.wet.has(key(to.c, to.r))) return { chance: 0, reason: 'wet' };
  if (state.cut.has(key(to.c, to.r))) return { chance: 0, reason: 'cut line' };
  const source = TERRAIN[state.terrain[key(from.c, from.r)]];
  const fuel = source.fuel;
  let chance = SPREAD.base + SPREAD.fuelBase + Math.min(fuel, 5) * SPREAD.fuelStep;

  const dir = directionBetween(from, to);
  const windDot = alignment(state.wind.dir, dir.x, dir.y);
  chance += windDot * (SPREAD.windBase + SPREAD.windGain * (state.wind.speed / 20));

  // Uphill is north on this board (the ridge is the top row).
  if (to.r < from.r) chance += SPREAD.slope;
  if (to.r > from.r) chance -= SPREAD.slope;

  chance += t.moisture * SPREAD.dryStep;
  chance = Math.max(0.05, Math.min(SPREAD.max, chance));

  const pct = Math.round(chance * 100);
  const why = [];
  if (windDot > 0.4) why.push('downwind');
  else if (windDot < -0.4) why.push('against wind');
  if (to.r < from.r) why.push('uphill');
  return { chance, pct, reason: why.length ? why.join(', ') : 'calm ground' };
}

// Advance the fire one round. Returns the attempts of this round.
export function fireStep(state) {
  const attempts = [];
  const burning = state.burning;
  const fresh = [];
  const seen = new Set();

  for (const src of burning) {
    for (const n of neighbours(src.c, src.r)) {
      const k = key(n.c, n.r);
      if (state.burned.has(k) || state.burningSet.has(k) || fresh.some((f) => key(f.c, f.r) === k)) continue;
      const { chance, pct, reason } = ignitionChance(state, src, n);
      const from = { c: src.c, r: src.r };
      if (chance === 0) {
        if (!seen.has(k)) {
          seen.add(k);
          attempts.push({ from, c: n.c, r: n.r, outcome: 'blocked', pct: 0, reason });
        }
        continue;
      }
      const roll = state.rng();
      if (roll < chance) {
        fresh.push(n);
        state.ignited += 1;
        attempts.push({ from, c: n.c, r: n.r, outcome: 'spread', pct, reason });
      } else {
        attempts.push({ from, c: n.c, r: n.r, outcome: 'held', pct, reason });
      }
    }
  }

  // Age the burning hexes: two rounds alight, then burnt ground.
  for (const b of burning) {
    b.left -= 1;
    if (b.left <= 0) {
      state.burned.add(key(b.c, b.r));
      state.burningSet.delete(key(b.c, b.r));
    }
  }
  state.burning = burning.filter((b) => b.left > 0);

  for (const f of fresh) {
    state.burning.push({ ...f, left: 2 });
    state.burningSet.add(key(f.c, f.r));
  }

  // A cabin burns when the fire reaches its hex.
  for (const cabin of state.cabins) {
    if (cabin.burned) continue;
    if (state.burningSet.has(key(cabin.c, cabin.r)) || state.burned.has(key(cabin.c, cabin.r))) {
      cabin.burned = true;
    }
  }

  return attempts;
}

// How many of the nearby hexes would catch next round, for the preview overlay.
export function threatMap(state) {
  const map = new Map();
  for (const src of state.burning) {
    for (const n of neighbours(src.c, src.r)) {
      const k = key(n.c, n.r);
      if (state.burned.has(k) || state.burningSet.has(k)) continue;
      const { chance } = ignitionChance(state, src, n);
      if (chance <= 0) continue;
      map.set(k, Math.max(map.get(k) ?? 0, chance));
    }
  }
  return map;
}
