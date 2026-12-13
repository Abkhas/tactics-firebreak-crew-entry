// FIREBREAK CREW: every number the game uses, in one data table, so the HUD
// and the ledger can only ever quote what the simulation actually did.
export const BOARD = { cols: 15, rows: 11, size: 26, rounds: 14, width: 1280, height: 800 };

// The hillside climbs toward the ridge at the top row: one terrace a row.
export const SLOPE = { metresPerRow: 2 };

export const TERRAIN = {
  grass: { label: 'Grass', fill: '#5d7a43', edge: '#4a6335', fuel: 2, burn: 1, moisture: 0 },
  brush: { label: 'Brush', fill: '#48622f', edge: '#374d24', fuel: 3, burn: 2, moisture: 0 },
  timber: { label: 'Timber', fill: '#39502f', edge: '#2a3d24', fuel: 4, burn: 2, moisture: 1 },
  rock: { label: 'Rock', fill: '#6b6d63', edge: '#55574f', fuel: 0, burn: 0, moisture: 0 },
  creek: { label: 'Creek', fill: '#39697a', edge: '#2b515e', fuel: 0, burn: 0, moisture: 3 },
  road: { label: 'Dirt road', fill: '#7b694a', edge: '#61523a', fuel: 0, burn: 0, moisture: 1 },
  ridge: { label: 'Ridge', fill: '#77815c', edge: '#5d6647', fuel: 1, burn: 1, moisture: 1 },
};

export const CREW = [
  {
    id: 'scout', name: 'SCOUT', role: 'Wind reader', hp: 5, move: 4, shape: 'diamond', color: '#6fc3f0',
    ability: 'readWind', abilityName: 'READ WIND', range: 0,
    desc: 'Reveals the next wind shift. Every crew member gets +1 move this round.',
  },
  {
    id: 'sawyer', name: 'SAWYER', role: 'Line cutter', hp: 6, move: 3, shape: 'triangle', color: '#4a9de0',
    ability: 'cut', abilityName: 'CUT LINE', range: 1,
    desc: 'Removes the fuel from one adjacent hex. Fire cannot cross a cut line.',
  },
  {
    id: 'pumper', name: 'PUMPER', role: 'Hose crew', hp: 6, move: 2, shape: 'square', color: '#3f86c9',
    ability: 'wet', abilityName: 'WET DOWN', range: 2,
    desc: 'Soaks a hex within 2: no ignition for 2 rounds, or knocks a burning hex back a round.',
  },
  {
    id: 'dozer', name: 'DOZER', role: 'Heavy line', hp: 8, move: 2, shape: 'hexagon', color: '#356fa8',
    ability: 'dig', abilityName: 'DIG LINE', range: 1,
    desc: 'Cuts the target hex and the hex beyond it, in a straight line.',
  },
];

export const SPREAD = {
  base: 0.3, fuelBase: 0.55, fuelStep: 0.2,
  windBase: 0.5, windGain: 1.2, slope: 0.25, dryStep: 0.12, max: 0.95,
};

export const WIND = {
  dirs: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
  vectors: {
    N: [0, -1], NE: [0.7071, -0.7071], E: [1, 0], SE: [0.7071, 0.7071],
    S: [0, 1], SW: [-0.7071, 0.7071], W: [-1, 0], NW: [-0.7071, -0.7071],
  },
  speeds: [8, 11, 14, 17, 20],
  shiftEvery: 3,
};

export const SCORE = { cabinSaved: 120, roundLeft: 40, blocked: 12, held: 3, unitLost: 80, contained: 200 };

export const COLORS = {
  bg: '#111812', boardBg: '#18211a', panel: '#1a241d', panelEdge: '#2f3d31',
  text: '#ece7d5', dim: '#9aa78f', faint: '#6d7b64',
  fire: '#ff7a1e', ember: '#ffc451', smoke: '#3a332c',
  wet: '#5aa7d6', cut: '#e8e0c2', move: '#5aa7ff', aim: '#ffb03a',
  danger: '#ff5d4a', good: '#7fd07f', ridge: '#c8c19a',
};
