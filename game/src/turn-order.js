// Turn order: the ribbon's order each round, who is still to act, and when the
// fire front takes its phase.
import { CREW, BOARD } from './config.js';

export function initiativeOrder(state) {
  return state.crew
    .filter((u) => u.alive)
    .map((u) => ({ kind: 'unit', id: u.id, name: u.name, color: u.color, done: u.acted && u.moveLeft === 0 }))
    .concat([{ kind: 'fire', id: 'fire', name: 'FIRE FRONT', color: '#ff7a1e', done: false }]);
}

export function allUnitsDone(state) {
  return state.crew.filter((u) => u.alive).every((u) => u.acted && u.moveLeft === 0);
}

export function roundLabel(state) {
  return `ROUND ${Math.min(state.round, BOARD.rounds)} / ${BOARD.rounds}`;
}

export function resetRound(state) {
  for (const u of state.crew) {
    if (!u.alive) continue;
    u.acted = false;
    u.moveLeft = CREW.find((d) => d.id === u.id).move;
  }
}
