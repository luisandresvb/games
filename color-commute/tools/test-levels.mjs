import { generateLevel, simulateIdeal, levelParams } from '../src/levelgen.js';
let fail = 0; const t0 = Date.now();
const rows = [];
for (let n = 1; n <= 300; n++) {
  const L = generateLevel(n);
  const seats = L.vehicles.reduce((s, v) => s + v.seats, 0);
  if (seats !== L.queue.length) { console.log('seat mismatch', n); fail++; }
  const a = simulateIdeal(L, L.concurrency), b = simulateIdeal(L, 4);
  if (!a.ok || !b.ok) { console.log('FAIL', n, a, b); fail++; }
  if (n <= 40 || n % 25 === 0) rows.push(`${n}\t${L.cols}x${L.rows}\tveh=${L.vehicles.length}\tpax=${L.queue.length}\tcolors=${L.colors}\tc=${L.concurrency}\tmyst=${L.vehicles.filter(v=>v.mystery).length}\tice=${L.vehicles.filter(v=>v.ice).map(v=>v.ice).join(',')}\tobs=${L.obstacles.length}${L.hard?'\tHARD':''}`);
}
console.log(rows.join('\n'));
console.log('fails', fail, 'time', Date.now() - t0, 'ms');
