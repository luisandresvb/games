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
};

export function load() {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { data = null; }
  const s = structuredClone(DEFAULTS);
  if (data && typeof data === 'object') {
    Object.assign(s, data);
    s.boosters = { ...DEFAULTS.boosters, ...(data.boosters || {}) };
    s.unlocked = { ...DEFAULTS.unlocked, ...(data.unlocked || {}) };
    s.settings = { ...DEFAULTS.settings, ...(data.settings || {}) };
    s.daily = { ...DEFAULTS.daily, ...(data.daily || {}) };
    s.stars = { ...(data.stars || {}) };
    s.seenIntro = { ...(data.seenIntro || {}) };
  }
  return s;
}

export function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode: progress lives in memory */ }
}

export function reset() {
  try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  return structuredClone(DEFAULTS);
}
