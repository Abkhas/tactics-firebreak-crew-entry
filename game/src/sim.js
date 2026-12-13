// The simulation: one game of FIREBREAK CREW, from the hillside to the final
// report. It owns the state, the round flow and the score; nothing here draws.
import { BOARD, CREW, SCORE, TERRAIN } from './config.js';
import { hashSeed, mulberry32 } from './random.js';
import { generateMap } from './mapgen.js';
import { makeWind, tickWind } from './wind.js';
import { fireStep } from './fire-spread.js';
import { applyAction, moveUnit, unitById } from './abilities.js';
import { resetRound, allUnitsDone } from './turn-order.js';
import { emptyLedger, recordRound } from './ledger.js';
import { key } from './grid.js';

export function createGame(seed = 1) {
  const rng = mulberry32(hashSeed(seed));
  const map = generateMap(seed, rng);
  const state = {
    seed,
    rng,
    cols: BOARD.cols,
    rows: BOARD.rows,
    terrain: map.terrain,
    round: 1,
    phase: 'crew',
    outcome: null, // 'contained' | 'ridge lost' | 'time up' | 'crew lost'
    crew: CREW.map((d, i) => ({
      id: d.id, name: d.name, hp: d.hp, maxHp: d.hp, color: d.color, shape: d.shape,
      c: map.crewStart[i].c, r: map.crewStart[i].r,
      moveLeft: d.move, acted: false, alive: true,
    })),
    cabins: map.cabins.map((c) => ({ ...c, burned: false })),
    burning: map.ignitions.map((i) => ({ ...i, left: 2 })),
    burningSet: new Set(map.ignitions.map((i) => key(i.c, i.r))),
    ignited: map.ignitions.length,
    initialIgnitions: map.ignitions.length,
    burned: new Set(),
    wet: new Map(),
    cut: new Set(),
    wind: makeWind(rng),
    windRevealed: false,
    scoutBoostRound: 0,
    ledger: emptyLedger(),
    events: [],
    damageTaken: 0,
    lastAction: null,
  };
  beginRound(state);
  return state;
}

export function beginRound(state) {
  if (state.round > BOARD.rounds) return;
  resetRound(state);
  state.phase = 'crew';
  state.events.push(`Round ${state.round}: crew up. Wind ${state.wind.dir} ${state.wind.speed} km/h.`);
}

export function selectableUnits(state) {
  return state.crew.filter((u) => u.alive);
}

export function tryMove(state, unitId, c, r) {
  const unit = unitById(state, unitId);
  if (!unit || !unit.alive || state.phase !== 'crew') return false;
  const moved = moveUnit(state, unit, c, r);
  if (moved) state.lastAction = { unit: unit.id, kind: 'move', c, r };
  return moved;
}

export function tryAction(state, unitId, action, c, r) {
  const unit = unitById(state, unitId);
  if (!unit || !unit.alive) return { ok: false, why: 'No crew member there' };
  if (state.phase !== 'crew') return { ok: false, why: 'The front is moving' };
  if (unit.acted) return { ok: false, why: 'Already acted this round' };
  const result = applyAction(state, unit, action, c, r);
  if (result.ok) {
    unit.acted = true;
    unit.moveLeft = 0;
    state.lastAction = { unit: unit.id, kind: action, c, r, ...result };
  }
  return result;
}

// End the crew phase: the front moves, the wind may shift, the ledger grows.
export function endCrewPhase(state) {
  if (state.phase !== 'crew') return null;
  state.phase = 'fire';

  const shift = tickWind(state.wind, state.rng);
  if (shift) {
    state.events.push(`Wind shifts ${shift.from} → ${shift.to}.`);
    state.windRevealed = false;
  }

  const attempts = fireStep(state);
  recordRound(state.ledger, state.round, attempts, shift ? shift.to : null, {
    burning: state.burning.length, burned: state.burned.size, ignited: state.ignited,
  });

  // Crew caught in the burn take damage.
  for (const u of state.crew) {
    if (!u.alive) continue;
    if (state.burningSet.has(key(u.c, u.r))) {
      u.hp -= 2;
      state.damageTaken += 2;
      state.events.push(`${u.name} caught by the front (-2 HP).`);
      if (u.hp <= 0) {
        u.alive = false;
        state.events.push(`${u.name} is lost.`);
      }
    }
  }

  // Wet ground dries.
  for (const [k, left] of state.wet) {
    if (left <= 1) state.wet.delete(k);
    else state.wet.set(k, left - 1);
  }

  const result = { attempts, shift };
  state.lastFire = result;
  checkEnd(state);
  if (!state.outcome) {
    state.round += 1;
    beginRound(state);
  }
  return result;
}

export function endUnitTurn(state) {
  const unit = state.crew.find((u) => u.alive && !(u.acted && u.moveLeft === 0));
  if (!unit) return;
  unit.acted = true;
  unit.moveLeft = 0;
}

export function checkEnd(state) {
  const cabinsLeft = state.cabins.filter((c) => !c.burned).length;
  const crewLeft = state.crew.filter((u) => u.alive).length;
  if (cabinsLeft === 0) state.outcome = 'ridge lost';
  else if (crewLeft === 0) state.outcome = 'crew lost';
  else if (state.burning.length === 0) state.outcome = 'contained';
  else if (state.round >= BOARD.rounds && state.phase === 'fire' && state.burning.length > 0) state.outcome = 'time up';
  if (state.outcome) state.phase = 'over';
}

export function score(state) {
  const cabinsSaved = state.cabins.filter((c) => !c.burned).length;
  const roundsLeft = Math.max(0, BOARD.rounds - state.round + 1);
  const lost = state.crew.filter((u) => !u.alive).length;
  return (
    cabinsSaved * SCORE.cabinSaved +
    roundsLeft * SCORE.roundLeft +
    state.ledger.blocked * SCORE.blocked +
    state.ledger.held * SCORE.held -
    lost * SCORE.unitLost +
    (state.outcome === 'contained' ? SCORE.contained : 0)
  );
}

export function frontSize(state) {
  return state.burning.length;
}

export function burnedCount(state) {
  return state.burned.size + state.burning.length;
}

export function cabinsSaved(state) {
  return state.cabins.filter((c) => !c.burned).length;
}

export function crewReady(state) {
  return !allUnitsDone(state);
}

export function terrainAt(state, c, r) {
  return TERRAIN[state.terrain[key(c, r)]];
}
