// Entry point: wires the canvas to the simulation, handles keyboard and mouse,
// and stages named scenes for screenshots (?shot=name&seed=n).
import { BOARD, CREW } from './config.js';
import { createGame, endCrewPhase, tryAction, tryMove, selectableUnits } from './sim.js';
import { buildView, drawGame, ORIGIN } from './render.js';
import { fromPixel, key, distance } from './grid.js';
import { actionPreview } from './preview.js';
import { moveRange, actionTargets, unitAt } from './abilities.js';
import { applyShot } from './shots.js';
import { windLabel } from './wind.js';
import { moveUnit } from './abilities.js';

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') ?? 5);

const state = createGame(seed);
const ui = {
  selected: state.crew[0].id,
  mode: 'move',
  showThreat: true,
  hover: null,
  preview: null,
};

let time = 0;
let staticShot = false;

if (shotName) {
  staticShot = applyShot(state, ui, shotName);
}

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = BOARD.width * dpr;
  canvas.height = BOARD.height * dpr;
  // The board never outgrows the window: a laptop viewport is shorter than 800px.
  const fit = Math.min(1, window.innerWidth / BOARD.width, window.innerHeight / BOARD.height);
  canvas.style.width = `${BOARD.width * fit}px`;
  canvas.style.height = `${BOARD.height * fit}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
resize();
window.addEventListener('resize', () => {
  // A resize resets the canvas bitmap, so a static shot has to be painted again.
  resize();
  if (staticShot) frame(900);
});

function selectedUnit() {
  return state.crew.find((u) => u.id === ui.selected) ?? null;
}

function hoverPreview() {
  if (!ui.hover) return null;
  const unit = selectedUnit();
  if (!unit || !unit.alive) return null;
  if (ui.mode === 'aim') {
    const def = CREW.find((d) => d.id === unit.id);
    if (distance(ui.hover, unit) <= def.range) return actionPreview(state, unit, def.ability, ui.hover.c, ui.hover.r);
    return null;
  }
  return null;
}

function boardHexFromEvent(e) {
  const rect = canvas.getBoundingClientRect();
  const sx = BOARD.width / rect.width;
  const sy = BOARD.height / rect.height;
  const x = (e.clientX - rect.left) * sx - ORIGIN.x;
  const y = (e.clientY - rect.top) * sy - ORIGIN.y;
  const hex = fromPixel(x, y);
  if (hex.c < 0 || hex.r < 0 || hex.c >= state.cols || hex.r >= state.rows) return null;
  return hex;
}

canvas.addEventListener('mousemove', (e) => {
  ui.hover = boardHexFromEvent(e);
  ui.preview = hoverPreview();
});

canvas.addEventListener('click', (e) => {
  const hex = boardHexFromEvent(e);
  if (!hex) return;
  const unit = selectedUnit();
  if (!unit || !unit.alive) return;

  if (ui.mode === 'aim') {
    const def = CREW.find((d) => d.id === unit.id);
    const result = tryAction(state, unit.id, def.ability, hex.c, hex.r);
    if (result.ok) {
      ui.mode = 'move';
      const next = selectableUnits(state).find((u) => !u.acted);
      if (next) ui.selected = next.id;
    }
    return;
  }

  const other = unitAt(state, hex.c, hex.r);
  if (other) {
    ui.selected = other.id;
    return;
  }
  if (!tryMove(state, unit.id, hex.c, hex.r)) return;
});

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k >= '1' && k <= '4') {
    const unit = state.crew[Number(k) - 1];
    if (unit?.alive) {
      ui.selected = unit.id;
      ui.mode = 'move';
    }
  } else if (k === 'e') {
    ui.mode = ui.mode === 'aim' ? 'move' : 'aim';
  } else if (k === ' ') {
    e.preventDefault();
    endCrewPhase(state);
    ui.selected = selectableUnits(state)[0]?.id ?? null;
    ui.mode = 'move';
  } else if (k === 'r') {
    location.search = `?seed=${Math.floor(Math.random() * 999) + 1}`;
  } else if (k === 'tab') {
    e.preventDefault();
    const alive = selectableUnits(state);
    const i = alive.findIndex((u) => u.id === ui.selected);
    ui.selected = alive[(i + 1) % alive.length].id;
    ui.mode = 'move';
  }
});

function frame(now) {
  time = staticShot ? 900 : now;
  // The preview follows the selection, the mode and the hovered hex, however they changed.
  ui.preview = hoverPreview();
  const view = buildView(state, ui, time);
  drawGame(ctx, view, time);
  if (!staticShot) requestAnimationFrame(frame);
}
if (staticShot) frame(900);
else requestAnimationFrame(frame);

// Screenshot hand-off: the capture waits for this flag instead of a timer.
if (staticShot) {
  ctx.getImageData(0, 0, 1, 1);
  requestAnimationFrame(() => requestAnimationFrame(() => { window.__shotReady = true; }));
}


void windLabel;

void moveRange;
void actionTargets;
void moveUnit;
void key;
