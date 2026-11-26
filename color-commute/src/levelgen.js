// Level generation for Color Commute.
//
// Guarantees: every generated level is solvable with the bays the player starts with.
//  1. The parking lot is built so that its "who blocks whom" graph has no cycles,
//     so some vehicle can always drive out.
//  2. We pick a valid exit order S and simulate an ideal dispatcher that keeps at
//     most `concurrency` buses docked. The passenger line is emitted from that
//     simulation, so following S (or anything at least as good) always wins.
//  3. Frozen buses get an ice counter <= the departures that happen before the ideal
//     dispatcher needs them, so they are always thawed in time.

import { mulberry32, randInt, pick, shuffle, weighted, clamp } from './rng.js';

export const DIR = { N: 0, E: 1, S: 2, W: 3 };
export const DV = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export const SEATS = { 2: 4, 3: 6, 4: 10 };
export const OBSTACLE = -2;
export const EMPTY = -1;

export const COLOR_NAMES = ['Red', 'Blue', 'Green', 'Yellow', 'Purple', 'Orange', 'Pink', 'Teal'];

export function isHoriz(dir) { return dir === DIR.E || dir === DIR.W; }

export function cellsOf(v) {
  const out = [];
  const h = isHoriz(v.dir);
  for (let i = 0; i < v.len; i++) out.push(h ? [v.c + i, v.r] : [v.c, v.r + i]);
  return out;
}

export function frontCell(v) {
  switch (v.dir) {
    case DIR.N: return [v.c, v.r];
    case DIR.E: return [v.c + v.len - 1, v.r];
    case DIR.S: return [v.c, v.r + v.len - 1];
    default: return [v.c, v.r];
  }
}

// Look along the vehicle's heading. Returns {free, blocker, dist, cell}
// dist = number of empty cells before the first blocker (or to the edge when free).
export function probeExit(v, occ, cols, rows) {
  const [dx, dy] = DV[v.dir];
  let [x, y] = frontCell(v);
  let dist = 0;
  x += dx; y += dy;
  while (x >= 0 && y >= 0 && x < cols && y < rows) {
    const o = occ[y * cols + x];
    if (o !== EMPTY && o !== v.id) return { free: false, blocker: o, dist, cell: [x, y] };
    dist++;
    x += dx; y += dy;
  }
  return { free: true, dist };
}

export function buildOcc(vehicles, obstacles, cols, rows) {
  const occ = new Int16Array(cols * rows).fill(EMPTY);
  for (const [c, r] of obstacles) occ[r * cols + c] = OBSTACLE;
  for (const v of vehicles) for (const [c, r] of cellsOf(v)) occ[r * cols + c] = v.id;
  return occ;
}

// Peel off free vehicles round by round. rounds = puzzle "depth".
function analyze(vehicles, obstacles, cols, rows) {
  const occ = buildOcc(vehicles, obstacles, cols, rows);
  let alive = vehicles.slice();
  let rounds = 0, initiallyFree = -1;
  while (alive.length) {
    const free = alive.filter((v) => probeExit(v, occ, cols, rows).free);
    if (initiallyFree < 0) initiallyFree = free.length;
    if (!free.length) break;
    rounds++;
    for (const v of free) for (const [c, r] of cellsOf(v)) occ[r * cols + c] = EMPTY;
    const set = new Set(free);
    alive = alive.filter((v) => !set.has(v));
  }
  return { rounds, stuck: alive, initiallyFree };
}

function genLayout(rng, P) {
  const { cols, rows } = P;
  const obstacles = [];
  const taken = new Set();
  for (let k = 0; k < P.obstacles; k++) {
    const c = randInt(rng, 1, cols - 2), r = randInt(rng, 1, rows - 2);
    const key = r * cols + c;
    if (!taken.has(key)) { taken.add(key); obstacles.push([c, r]); }
  }
  let vehicles = [];
  const occ = new Int16Array(cols * rows).fill(EMPTY);
  for (const [c, r] of obstacles) occ[r * cols + c] = OBSTACLE;
  const target = Math.round(P.density * (cols * rows - obstacles.length));
  let filled = 0;
  for (let a = 0; a < 4000 && filled < target; a++) {
    const len = weighted(rng, P.lenWeights);
    const h = rng() < 0.5;
    if ((h && len > cols) || (!h && len > rows)) continue;
    const c = randInt(rng, 0, cols - (h ? len : 1));
    const r = randInt(rng, 0, rows - (h ? 1 : len));
    let ok = true;
    for (let i = 0; i < len && ok; i++) {
      const x = h ? c + i : c, y = h ? r : r + i;
      if (occ[y * cols + x] !== EMPTY) ok = false;
    }
    if (!ok) continue;
    const dir = h ? (rng() < 0.5 ? DIR.E : DIR.W) : (rng() < 0.5 ? DIR.N : DIR.S);
    const v = { id: vehicles.length, len, dir, c, r };
    vehicles.push(v);
    for (const [x, y] of cellsOf(v)) occ[y * cols + x] = v.id;
    filled += len;
  }
  // Break every blocking cycle: flip a stuck vehicle once, remove it if it is still stuck later.
  const flipped = new Set();
  for (let iter = 0; iter < 600; iter++) {
    const an = analyze(vehicles, obstacles, cols, rows);
    if (!an.stuck.length) break;
    const v = pick(rng, an.stuck);
    if (!flipped.has(v)) { v.dir = (v.dir + 2) % 4; flipped.add(v); }
    else vehicles = vehicles.filter((x) => x !== v);
  }
  vehicles.forEach((v, i) => (v.id = i));
  return { vehicles, obstacles };
}

// A random valid exit order (each vehicle is free once the earlier ones are gone).
function randomOrder(rng, vehicles, obstacles, cols, rows) {
  const occ = buildOcc(vehicles, obstacles, cols, rows);
  let alive = vehicles.slice();
  const order = [];
  while (alive.length) {
    const free = alive.filter((v) => probeExit(v, occ, cols, rows).free);
    const v = pick(rng, free);
    order.push(v);
    for (const [c, r] of cellsOf(v)) occ[r * cols + c] = EMPTY;
    alive = alive.filter((x) => x !== v);
  }
  return order;
}

function assignColors(rng, order, P) {
  const counts = new Array(P.colors).fill(0);
  order.forEach((v, i) => {
    const recent = new Set();
    for (let j = Math.max(0, i - P.concurrency + 1); j < i; j++) recent.add(order[j].color);
    let cands = [];
    for (let k = 0; k < P.colors; k++) if (!recent.has(k) || rng() < P.sameColorChance) cands.push(k);
    if (!cands.length) cands = [...Array(P.colors).keys()];
    const w = cands.map((k) => [k, 1 / (1 + counts[k] * counts[k])]);
    v.color = weighted(rng, w);
    counts[v.color] += SEATS[v.len];
  });
}

// Ideal dispatcher simulation -> passenger line.
function emitQueue(rng, order, P) {
  const docked = []; // in dock order: {v, remaining}
  const queue = [];
  const departuresBefore = new Map();
  let idx = 0, departures = 0, last = null;
  for (;;) {
    while (docked.length < P.concurrency && idx < order.length) {
      const v = order[idx++];
      departuresBefore.set(v, departures);
      docked.push({ v, remaining: SEATS[v.len] });
    }
    if (!docked.length) break;
    let t;
    if (last && docked.includes(last) && rng() < P.stick) t = last;
    else t = weighted(rng, docked.map((d) => [d, d.remaining]));
    const color = t.v.color;
    queue.push(color);
    // passengers always take the earliest-docked bus of their color (same rule as the game)
    const consumer = docked.find((d) => d.v.color === color && d.remaining > 0);
    consumer.remaining--;
    if (consumer.remaining === 0) {
      docked.splice(docked.indexOf(consumer), 1);
      departures++;
    }
    last = docked.includes(t) ? t : null;
  }
  return { queue, departuresBefore };
}

export function levelParams(n) {
  const phase = n % 5; // 0 = hard level, 1 = breather
  const hard = n >= 5 && phase === 0;
  const intro = n === 6 || n === 8 || n === 13;
  const saw = intro ? -0.7 : [1.0, -0.7, -0.2, 0.2, 0.5][phase];
  const base = clamp((n - 1) / 45, 0, 1);
  const d = clamp(base + saw * 0.14, 0, 1.15);
  const cols = 5 + (n >= 4 ? 1 : 0) + (n >= 12 ? 1 : 0) + (n >= 30 ? 1 : 0);
  const rows = cols + 1 + (n >= 18 ? 1 : 0);
  return {
    n, hard, cols, rows,
    density: clamp(0.58 + 0.24 * d, 0.5, 0.86),
    colors: clamp(3 + Math.floor(n / 7), 3, 8),
    concurrency: n < 4 ? 2 : hard ? 4 : 3,
    stick: clamp(0.7 - 0.25 * d, 0.38, 0.75),
    sameColorChance: 0.12,
    mystery: n >= 8 ? clamp(0.14 + 0.008 * (n - 8), 0, 0.36) : 0,
    ice: n === 13 ? 1 : n >= 13 ? clamp(1 + Math.floor((n - 13) / 9), 1, 3) : 0,
    obstacles: n >= 6 ? Math.min(4, 1 + Math.floor(n / 14)) : 0,
    lenWeights: n < 4 ? { 2: 5, 3: 3, 4: 1 } : { 2: 4, 3: 4, 4: 2 },
    candidates: hard ? 18 : 10,
    seed: (n * 2654435761) >>> 0,
  };
}

function tutorialLevel() {
  // 5x5 lot: the red car blocks the blue van, teaching "free the way first".
  const vehicles = [
    { id: 0, len: 2, dir: DIR.W, c: 1, r: 0, color: 0 }, // red car, free
    { id: 1, len: 3, dir: DIR.N, c: 2, r: 1, color: 1 }, // blue van, blocked by red car
    { id: 2, len: 3, dir: DIR.S, c: 4, r: 2, color: 0 }, // red van, free
    { id: 3, len: 2, dir: DIR.W, c: 0, r: 4, color: 1 }, // blue car, free
  ];
  return { cols: 5, rows: 5, vehicles, obstacles: [], order: [0, 1, 2, 3].map((i) => vehicles[i]) };
}

export function generateLevel(n) {
  const P = levelParams(n);
  const rng = mulberry32(P.seed);
  let layout, order;
  if (n === 1) {
    const t = tutorialLevel();
    P.cols = t.cols; P.rows = t.rows; P.colors = 2; P.concurrency = 2; P.stick = 0.8;
    layout = t; order = t.order;
  } else {
    let best = null, bestScore = -Infinity;
    for (let k = 0; k < P.candidates; k++) {
      const L = genLayout(rng, P);
      if (L.vehicles.length < 3) continue;
      const an = analyze(L.vehicles, L.obstacles, P.cols, P.rows);
      const cells = L.vehicles.reduce((s, v) => s + v.len, 0);
      // reward depth and density, punish too many immediately-free vehicles
      const freeRatio = an.initiallyFree / L.vehicles.length;
      const targetDepth = 2 + Math.min(6, n / 6) + (P.hard ? 1.5 : 0);
      const score = -Math.abs(an.rounds - targetDepth) * 1.5 + cells * 0.08 - freeRatio * 3 + rng() * 0.5;
      if (score > bestScore) { bestScore = score; best = L; }
    }
    layout = best;
    order = randomOrder(rng, layout.vehicles, layout.obstacles, P.cols, P.rows);
    assignColors(rng, order, P);
  }

  const { queue, departuresBefore } = emitQueue(rng, order, P);

  // Specials
  const occ = buildOcc(layout.vehicles, layout.obstacles, P.cols, P.rows);
  for (const v of layout.vehicles) {
    v.seats = SEATS[v.len];
    v.mystery = false;
    v.ice = 0;
  }
  if (P.mystery > 0) {
    for (const v of layout.vehicles) {
      if (!probeExit(v, occ, P.cols, P.rows).free && rng() < P.mystery) v.mystery = true;
    }
  }
  if (P.ice > 0) {
    const cands = shuffle(rng, order.filter((v) => departuresBefore.get(v) >= 2));
    for (let i = 0; i < Math.min(P.ice, cands.length); i++) {
      const v = cands[i];
      const D = departuresBefore.get(v);
      const hi = Math.min(D, 6);
      v.ice = randInt(rng, Math.min(hi, Math.max(2, Math.floor(D * 0.5))), hi);
      v.mystery = false;
    }
  }

  return {
    n,
    hard: P.hard,
    cols: P.cols,
    rows: P.rows,
    colors: P.colors,
    concurrency: P.concurrency,
    bays: 4,
    extraBays: 1,
    obstacles: layout.obstacles.map(([c, r]) => [c, r]),
    vehicles: layout.vehicles.map((v) => ({ ...v })),
    order: order.map((v) => v.id),
    queue,
  };
}

// Headless check used by tests: an ideal dispatcher following `order` with `bays` bays.
export function simulateIdeal(level, bays = level.bays) {
  const byId = new Map(level.vehicles.map((v) => [v.id, { ...v, filled: 0 }]));
  const occ = buildOcc(level.vehicles, level.obstacles, level.cols, level.rows);
  const queue = level.queue.slice();
  const docked = [];
  let idx = 0, departures = 0, steps = 0;
  while (queue.length && steps++ < 100000) {
    while (docked.length < bays && idx < level.order.length) {
      const v = byId.get(level.order[idx]);
      if (v.ice > departures) break;
      if (!probeExit(v, occ, level.cols, level.rows).free) return { ok: false, reason: `bus ${v.id} not free` };
      for (const [c, r] of cellsOf(v)) occ[r * level.cols + c] = EMPTY;
      docked.push(v); idx++;
    }
    const color = queue[0];
    const t = docked.find((b) => b.color === color && b.filled < b.seats);
    if (!t) return { ok: false, reason: `stuck with ${queue.length} left`, docked: docked.map((d) => d.color), color };
    queue.shift();
    t.filled++;
    if (t.filled === t.seats) { docked.splice(docked.indexOf(t), 1); departures++; }
  }
  return { ok: queue.length === 0 };
}
