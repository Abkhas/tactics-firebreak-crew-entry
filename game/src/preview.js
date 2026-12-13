// Preview: the odds shown before a move is committed. A cut hex reads 0%,
// a wet hex reads 0% for two rounds, and each front hex shows what it threatens.
import { beyond, key } from './grid.js';
import { ignitionChance, threatMap } from './fire-spread.js';
import { SLOPE, TERRAIN } from './config.js';

// Height of a row on the hillside: the ridge row is the top of the slope.
export function elevation(state, r) {
  return (state.rows - 1 - r) * SLOPE.metresPerRow;
}

// What the hovered hex holds, in at most three short lines.
export function hexReadout(state, c, r) {
  const k = key(c, r);
  const t = TERRAIN[state.terrain[k]];
  const burning = state.burning.find((b) => b.c === c && b.r === r);
  const tags = [];
  if (burning) tags.push(`Burning · ${burning.left} round${burning.left === 1 ? '' : 's'} left`);
  else if (state.burned.has(k)) tags.push('Burned ground');
  if (state.cut.has(k)) tags.push('Cut line');
  if (state.wet.has(k)) tags.push(`Wet · ${state.wet.get(k)} rounds`);
  const lines = [];
  if (tags.length) lines.push(tags.join(' · '));
  const threat = hexThreat(state, c, r);
  if (!burning && !state.burned.has(k) && threat) {
    lines.push(threat.pct > 0 ? `Ignition ${threat.pct}% · ${threat.reason}` : `No ignition · ${threat.reason}`);
  }
  const unit = state.crew.find((u) => u.alive && u.c === c && u.r === r);
  if (unit) lines.push(`${unit.name} · HP ${unit.hp}/${unit.maxHp} · ${unit.acted ? 'done' : 'ready'}`);
  return { title: `${t.label} at ${c},${r} · ${elevation(state, r)} m`, lines };
}

// Odds that a specific hex ignites next round from any burning neighbour.
export function hexThreat(state, c, r) {
  const k = key(c, r);
  if (state.burningSet.has(k) || state.burned.has(k)) return null;
  let best = null;
  for (const b of state.burning) {
    const { chance, pct, reason } = ignitionChance(state, b, { c, r });
    if (chance <= 0) {
      if (!best) best = { pct: 0, reason };
      continue;
    }
    if (!best || pct > best.pct) best = { pct, reason };
  }
  return best;
}

// What the whole front would threaten next round, for the danger overlay.
export function frontPreview(state) {
  return threatMap(state);
}

// The price of the fork: what the front would gain this round if the crew
// does nothing, against what it would gain if this one order lands first.
// Both sides are the exact sum of the ignition chances (the expectation of
// spread attempts), so the difference is the exact expected price.
export function pricedFork(state, unit, action, c, r) {
  const sum = () => {
    let s = 0;
    for (const v of threatMap(state).values()) s += v;
    return s;
  };
  const before = sum();
  let after = before;
  const k = key(c, r);
  if (action === 'cut' || action === 'dig') {
    const t = TERRAIN[state.terrain[k]];
    if (t.fuel > 0) after -= threatMap(state).get(k) ?? 0;
    const beyondHex = beyond(unit, { c, r });
    if (action === 'dig' && beyondHex) after -= threatMap(state).get(key(beyondHex.c, beyondHex.r)) ?? 0;
  } else if (action === 'wet') {
    if (state.burningSet.has(k)) {
      // Knocking a burning hex back keeps its neighbours' odds for one more round.
      after = before;
    } else {
      after -= threatMap(state).get(k) ?? 0;
    }
  } else if (action === 'readWind') {
    after = before;
  }
  after = Math.max(0, after);
  const price = before - after;
  return {
    before: Math.round(before * 10) / 10,
    after: Math.round(after * 10) / 10,
    price: Math.round(price * 10) / 10,
    gain: action === 'readWind' || (action === 'wet' && state.burningSet.has(k)),
  };
}

// Text for the action preview panel: what cutting or wetting this hex changes.
export function actionPreview(state, unit, action, c, r) {
  const k = key(c, r);
  const t = TERRAIN[state.terrain[k]];
  const before = hexThreat(state, c, r);
  const fork = pricedFork(state, unit, action, c, r);
  const priceLine = fork.gain
    ? `Fork price: info only (${fork.before} expected rows)`
    : `Fork price: ${fork.before} → ${fork.after} (${fork.price} less spread expected)`;
  if (action === 'cut' || action === 'dig') {
    return {
      title: `${t.label} at ${c},${r} · ${elevation(state, r)} m`,
      lines: [
        `Fuel ${t.fuel} → 0`,
        `Ignition ${before ? before.pct + '%' : 'unreachable'} → 0%`,
        priceLine,
        'A cut line never burns.',
      ],
    };
  }
  if (action === 'wet') {
    const burning = state.burningSet.has(k);
    return {
      title: `${t.label} at ${c},${r} · ${elevation(state, r)} m`,
      lines: burning
        ? [`Alight: burns ${state.burning.find((b) => key(b.c, b.r) === k)?.left ?? 0} rounds`, 'Wetting cuts 1 round off it', priceLine]
        : [`Ignition ${before ? before.pct + '%' : 'unreachable'} → 0%`, 'Wet ground holds 2 rounds', priceLine],
    };
  }
  return { title: 'Read the wind', lines: [`Now: ${state.wind.dir} ${state.wind.speed} km/h`, `Next: ${state.wind.nextDir} ${state.wind.nextSpeed} km/h`, priceLine] };
}
