// Plays levels with a simple human-like strategy (no lookahead search) to gauge difficulty.
import { generateLevel, probeExit, cellsOf, buildOcc, EMPTY } from '../src/levelgen.js';

function play(level, bays = 4) {
  const { cols, rows } = level;
  const buses = level.vehicles.map((v) => ({ ...v, state: 'lot', filled: 0, hidden: v.mystery }));
  const occ = buildOcc(level.vehicles, level.obstacles, cols, rows);
  const queue = level.queue.slice();
  let docked = [], departures = 0, moves = 0;
  const free = (b) => probeExit(b, occ, cols, rows);
  const reveal = () => buses.forEach((b) => { if (b.state === 'lot' && b.hidden && free(b).free) b.hidden = false; });
  reveal();
  for (let guard = 0; guard < 5000; guard++) {
    // board
    let progressed = false;
    while (queue.length) {
      const t = docked.find((b) => b.color === queue[0] && b.filled < b.seats);
      if (!t) break;
      queue.shift(); t.filled++; progressed = true;
      if (t.filled === t.seats) {
        docked = docked.filter((x) => x !== t); departures++;
        buses.forEach((b) => { if (b.state === 'lot' && b.ice > 0) b.ice--; });
      }
    }
    if (!queue.length) return { win: true, moves };
    if (docked.length >= bays) return { win: false, left: queue.length, moves };
    const cands = buses.filter((b) => b.state === 'lot' && b.ice <= 0 && free(b).free);
    if (!cands.length) return { win: false, left: queue.length, moves, frozen: true };
    // first color in line not covered by parked buses
    const cover = new Map();
    docked.forEach((b) => cover.set(b.color, (cover.get(b.color) || 0) + b.seats - b.filled));
    let need = null;
    for (const c of queue) { if ((cover.get(c) || 0) > 0) cover.set(c, cover.get(c) - 1); else { need = c; break; } }
    let pick = cands.find((b) => !b.hidden && b.color === need);
    if (!pick) {
      // dig: free blocker on the way out of the nearest bus of the needed color
      const wanted = buses.filter((b) => b.state === 'lot' && !b.hidden && b.color === need);
      for (const w of wanted) {
        let cur = w;
        for (let d = 0; d < 20; d++) {
          const p = free(cur);
          if (p.free) { if (cur !== w && cur.ice <= 0) pick = cur; break; }
          if (p.blocker < 0) break;
          cur = buses[p.blocker];
        }
        if (pick) break;
      }
    }
    if (!pick) {
      // otherwise the free bus whose color shows up soonest in the line
      let best = Infinity;
      for (const b of cands) {
        const i = b.hidden ? 999 : queue.indexOf(b.color);
        const score = i < 0 ? 5000 : i;
        if (score < best) { best = score; pick = b; }
      }
    }
    pick.state = 'docked'; docked.push(pick); moves++;
    for (const [c, r] of cellsOf(pick)) occ[r * cols + c] = EMPTY;
    reveal();
  }
  return { win: false, loop: true };
}

const N = Number(process.argv[2] || 60);
const rows = [];
let wins = 0, wins5 = 0;
for (let n = 1; n <= N; n++) {
  const L = generateLevel(n);
  const r4 = play(L, 4), r5 = play(L, 5);
  wins += r4.win; wins5 += r5.win;
  rows.push(`${String(n).padStart(3)}${L.hard ? ' H' : '  '} 4 bays:${r4.win ? 'WIN ' : 'lose'}${r4.win ? '' : ` (${r4.left} left)`}  5 bays:${r5.win ? 'WIN' : 'lose'}`);
}
console.log(rows.join('\n'));
console.log(`greedy win rate: 4 bays ${wins}/${N}, 5 bays ${wins5}/${N}`);
