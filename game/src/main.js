// Entry point: wires the canvas to the simulation, handles keyboard and mouse,
// and stages named scenes for screenshots (?shot=name&seed=n).
import { BOARD, CREW } from './config.js';
import { createGame, endCrewPhase, tryAction, tryMove, selectableUnits } from './sim.js';
import { buildView, drawGame, ORIGIN } from './render.js';
import { fromPixel, distance } from './grid.js';
import { actionPreview, elevation, hexReadout } from './preview.js';
import { moveRange, unitAt } from './abilities.js';
import { applyShot } from './shots.js';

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
  hotHover: null,
  regions: [],
  toast: null,
};

// Short feedback line after an order; it fades out on its own.
function say(text, color) {
  ui.toast = { text, color, until: performance.now() + 2400 };
}

// CSS-pixel position inside the canvas, whatever size it is displayed at.
function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * BOARD.width,
    y: ((e.clientY - rect.top) / rect.height) * BOARD.height,
  };
}

function regionAt(p) {
  return ui.regions.find((g) => p.x >= g.x && p.x <= g.x + g.w && p.y >= g.y && p.y <= g.y + g.h) ?? null;
}

// Debug handle for the smoke test: the live state and UI, read only.
window.__game = { state, ui };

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
    return { title: 'Out of range', lines: [`${def.abilityName} reaches ${def.range} hex${def.range === 1 ? '' : 'es'}.`] };
  }
  const readout = hexReadout(state, ui.hover.c, ui.hover.r);
  if (unit.acted || unit.moveLeft <= 0) return readout;
  const reach = moveRange(state, unit).hexes.find((h) => h.c === ui.hover.c && h.r === ui.hover.r);
  if (!reach) return readout;
  return {
    title: `Move to ${ui.hover.c},${ui.hover.r} · ${elevation(state, ui.hover.r)} m`,
    lines: [`Cost ${reach.cost} · ${unit.moveLeft - reach.cost} move left`, ...readout.lines],
  };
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
  const region = regionAt(canvasPoint(e));
  ui.hotHover = region?.id ?? null;
  if (region) {
    ui.hover = null;
    ui.preview = null;
    return;
  }
  ui.hover = boardHexFromEvent(e);
  ui.preview = hoverPreview();
});

canvas.addEventListener('click', (e) => {
  const region = regionAt(canvasPoint(e));
  if (region) {
    if (region.id === 'endRound') {
      endCrewPhase(state);
      ui.selected = selectableUnits(state)[0]?.id ?? null;
      ui.mode = 'move';
    } else if (region.id.startsWith('unit:')) {
      const unit = state.crew.find((u) => u.id === region.id.slice(5));
      if (unit?.alive) {
        ui.selected = unit.id;
        ui.mode = 'move';
      }
    }
    return;
  }
  const hex = boardHexFromEvent(e);
  if (!hex) return;
  const unit = selectedUnit();
  if (!unit || !unit.alive) return;

  if (ui.mode === 'aim') {
    const def = CREW.find((d) => d.id === unit.id);
    const result = tryAction(state, unit.id, def.ability, hex.c, hex.r);
    if (result.ok) {
      ui.mode = 'move';
      say(`${result.label ?? def.abilityName} · ${result.detail ?? 'done'}`, '#8fe0a0');
      const next = selectableUnits(state).find((u) => !u.acted);
      if (next) ui.selected = next.id;
    } else {
      say(result.why ?? 'No effect there', '#ffb08a');
    }
    return;
  }

  const other = unitAt(state, hex.c, hex.r);
  if (other) {
    ui.selected = other.id;
    ui.mode = 'move';
    return;
  }
  if (!tryMove(state, unit.id, hex.c, hex.r)) {
    say(unit.moveLeft > 0 ? 'Out of reach this move' : 'No move left this round', '#ffb08a');
  }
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
    const unit = selectedUnit();
    if (!unit || !unit.alive) say('Select a crew member first', '#ffb08a');
    else if (unit.acted) say(`${unit.name} already acted this round`, '#ffb08a');
    else ui.mode = ui.mode === 'aim' ? 'move' : 'aim';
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

