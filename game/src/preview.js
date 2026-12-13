// Preview: the odds shown before a move is committed. A cut hex reads 0%,
// a wet hex reads 0% for two rounds, and each front hex shows what it threatens.
import { key } from './grid.js';
import { ignitionChance, threatMap } from './fire-spread.js';
import { TERRAIN } from './config.js';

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

// Text for the action preview panel: what cutting or wetting this hex changes.
export function actionPreview(state, unit, action, c, r) {
  const k = key(c, r);
  const t = TERRAIN[state.terrain[k]];
  const before = hexThreat(state, c, r);
  if (action === 'cut' || action === 'dig') {
    return {
      title: `${t.label} at ${c},${r}`,
      lines: [
        `Fuel ${t.fuel} → 0`,
        `Ignition ${before ? before.pct + '%' : 'unreachable'} → 0%`,
        'A cut line never burns.',
      ],
    };
  }
  if (action === 'wet') {
    const burning = state.burningSet.has(k);
    return {
      title: `${t.label} at ${c},${r}`,
      lines: burning
        ? [`Alight: burns ${state.burning.find((b) => key(b.c, b.r) === k)?.left ?? 0} rounds`, 'Wetting cuts 1 round off it']
        : [`Ignition ${before ? before.pct + '%' : 'unreachable'} → 0%`, 'Wet ground holds 2 rounds'],
    };
  }
  return { title: 'Read the wind', lines: [`Now: ${state.wind.dir} ${state.wind.speed} km/h`, `Next: ${state.wind.nextDir} ${state.wind.nextSpeed} km/h`] };
}
