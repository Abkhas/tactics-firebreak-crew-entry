// Named scenes for the screenshots: each one stages a game state and a UI
// moment, so every shot is a real render of the game's own code.
import { createGame, endCrewPhase, tryAction, tryMove, score, burnedCount, frontSize, cabinsSaved } from './sim.js';
import { CREW } from './config.js';
import { distance, key } from './grid.js';
import { moveRange } from './abilities.js';

// A greedy crew policy: walk toward the front, then cut or wet the nearest
// threatened ground. Used only to stage scenes; the player does this by hand.
function autoRound(state) {
  for (const unit of state.crew) {
    if (!unit.alive || unit.acted) continue;
    const def = CREW.find((d) => d.id === unit.id);
    const burning = state.burning;
    if (burning.length === 0) break;

    const nearest = (from) => Math.min(...burning.map((b) => distance(from, b)));
    let best = null;
    for (const h of moveRange(state, unit).hexes) {
      const d = nearest(h);
      if (!best || d < best.d) best = { ...h, d };
    }
    if (best && best.d < nearest(unit)) tryMove(state, unit.id, best.c, best.r);

    if (def.ability === 'readWind') {
      tryAction(state, unit.id, 'readWind', unit.c, unit.r);
      continue;
    }
    const targets = [];
    for (const b of burning) {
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
    if (!acted) {
      for (const b of burning) if (tryAction(state, unit.id, def.ability, b.c, b.r).ok) break;
    }
  }
  endCrewPhase(state);
}

function play(state, rounds) {
  for (let i = 0; i < rounds && !state.outcome; i++) autoRound(state);
}

function firstThreat(state) {
  for (const b of state.burning) {
    for (const n of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const c = b.c + n[0];
      const r = b.r + n[1];
      if (c < 0 || r < 0 || c >= state.cols || r >= state.rows) continue;
      if (state.burningSet.has(key(c, r)) || state.burned.has(key(c, r))) continue;
      return { c, r };
    }
  }
  return null;
}

export const SCENES = {
  // Opening: the whole hillside, the crew at camp, the front at the south edge.
  start: {
    seed: 5,
    stage(state, ui) {
      ui.selected = 'scout';
      ui.mode = 'aim';
      ui.showThreat = true;
      ui.hover = firstThreat(state);
    },
  },
  // Mid-game cover: the front leaning in the wind, cut lines and wet ground,
  // a full ledger and a pumper aiming with its odds in the preview panel.
  cover: {
    seed: 5,
    stage(state, ui) {
      play(state, 6);
      ui.selected = 'pumper';
      ui.mode = 'aim';
      ui.showThreat = true;
      ui.hover = firstThreat(state);
    },
  },
  // Late drama: the front close to the ridge, cabins at stake.
  front: {
    seed: 3,
    stage(state, ui) {
      play(state, 12);
      ui.selected = 'dozer';
      ui.mode = 'aim';
      ui.showThreat = true;
      ui.hover = firstThreat(state);
    },
  },
  // The report at the end of the game.
  report: {
    seed: 1,
    stage(state, ui) {
      let guard = 0;
      while (!state.outcome && guard++ < 20) autoRound(state);
      ui.selected = state.crew.find((u) => u.alive)?.id ?? null;
      ui.mode = 'move';
    },
  },
};

export function applyShot(state, ui, name) {
  const scene = SCENES[name];
  if (!scene) return false;
  scene.stage(state, ui);
  return true;
}

export function shotFacts(state) {
  return {
    front: frontSize(state), cabins: cabinsSaved(state), burned: burnedCount(state),
    score: score(state), round: state.round,
  };
}
