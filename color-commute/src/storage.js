const KEY = 'color-commute-save-v1';

const DEFAULTS = {
  level: 1,
  coins: 150,
  boosters: { line: 0, heli: 0, bay: 0 },
  unlocked: { line: false, heli: false, bay: false },
  stars: {},
  settings: { sfx: true, music: true, haptics: true },
  daily: { last: '', streak: 0 },
  seenIntro: {},
  totalPax: 0,
  rushes: 0,
  inProgress: null, // snapshot of the level being played (see Game.snapshot)
  savedAt: 0,
  resetAt: 0,
};

const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

// Fill gaps and repair types so a save from an older version (or a damaged one) still loads.
export function normalize(data) {
  const s = structuredClone(DEFAULTS);
  if (!data || typeof data !== 'object') return s;
  Object.assign(s, data);
  s.level = Math.max(1, Math.floor(num(data.level, 1)));
  s.coins = Math.max(0, Math.floor(num(data.coins, DEFAULTS.coins)));
  s.boosters = { ...DEFAULTS.boosters, ...(data.boosters || {}) };
  s.unlocked = { ...DEFAULTS.unlocked, ...(data.unlocked || {}) };
  s.settings = { ...DEFAULTS.settings, ...(data.settings || {}) };
  s.daily = { ...DEFAULTS.daily, ...(data.daily || {}) };
  s.stars = { ...(data.stars || {}) };
  s.seenIntro = { ...(data.seenIntro || {}) };
  s.totalPax = num(data.totalPax, 0);
  s.rushes = num(data.rushes, 0);
  s.savedAt = num(data.savedAt, 0);
  s.resetAt = num(data.resetAt, 0);
  s.inProgress = data.inProgress && typeof data.inProgress === 'object' ? data.inProgress : null;
  return s;
}

export function load() {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { data = null; }
  return normalize(data);
}

export function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode: progress lives in memory (and the cloud, when available) */ }
}

export function reset() {
  try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  const s = structuredClone(DEFAULTS);
  s.resetAt = Date.now();
  return s;
}

// Combine this device's save with the account copy without ever moving a player backwards:
// the further-along save is the base, and anything earned on the other side is kept.
export function merge(local, remoteRaw) {
  if (!remoteRaw) return { data: local, from: 'local' };
  const remote = normalize(remoteRaw);
  // "Reset progress" on one side wins over anything older on the other
  if (remote.resetAt > local.savedAt && remote.resetAt > local.resetAt) return { data: remote, from: 'remote' };
  if (local.resetAt > remote.savedAt) return { data: local, from: 'local' };
  const remoteAhead = remote.level > local.level || (remote.level === local.level && remote.savedAt > local.savedAt);
  const base = structuredClone(remoteAhead ? remote : local);
  const other = remoteAhead ? local : remote;
  base.level = Math.max(base.level, other.level);
  for (const [k, v] of Object.entries(other.stars)) base.stars[k] = Math.max(num(base.stars[k], 0), num(v, 0));
  for (const k of Object.keys(base.unlocked)) base.unlocked[k] = !!(base.unlocked[k] || other.unlocked[k]);
  for (const [k, v] of Object.entries(other.seenIntro)) if (v) base.seenIntro[k] = true;
  base.totalPax = Math.max(base.totalPax, other.totalPax);
  base.rushes = Math.max(base.rushes, other.rushes);
  return { data: base, from: remoteAhead ? 'remote' : 'local' };
}
