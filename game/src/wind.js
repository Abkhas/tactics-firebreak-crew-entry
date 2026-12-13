// Wind: direction, speed and the next shift. Wind is what makes the fire front
// lean, and the Scout is the only crew member who can see what comes next.
import { WIND } from './config.js';
import { pick } from './random.js';

export function makeWind(rng) {
  const dir = pick(rng, WIND.dirs);
  const speed = pick(rng, WIND.speeds);
  return { dir, speed, nextDir: rollNext(rng, dir), nextSpeed: pick(rng, WIND.speeds), roundsToShift: WIND.shiftEvery };
}

function rollNext(rng, dir) {
  const i = WIND.dirs.indexOf(dir);
  const step = 1 + Math.floor(rng() * 3); // 45, 90 or 135 degrees
  const sign = rng() < 0.5 ? -1 : 1;
  return WIND.dirs[(i + sign * step + WIND.dirs.length) % WIND.dirs.length];
}

export function vector(dir) {
  return WIND.vectors[dir];
}

// Dot product of the wind with a unit direction: 1 downwind, -1 upwind.
export function alignment(dir, dx, dy) {
  const v = vector(dir);
  return v[0] * dx + v[1] * dy;
}

export function tickWind(wind, rng) {
  wind.roundsToShift -= 1;
  if (wind.roundsToShift > 0) return null;
  const was = `${wind.dir} ${wind.speed}`;
  wind.dir = wind.nextDir;
  wind.speed = wind.nextSpeed;
  wind.nextDir = rollNext(rng, wind.dir);
  wind.nextSpeed = pick(rng, WIND.speeds);
  wind.roundsToShift = WIND.shiftEvery;
  return { from: was, to: `${wind.dir} ${wind.speed}` };
}

export function windLabel(wind) {
  return `${wind.dir} ${wind.speed} km/h`;
}
