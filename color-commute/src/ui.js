import * as THREE from 'three';
import { Overlay, Confetti } from './fx.js';
import { PALETTE_CSS, roofY } from './models.js';
import { THEMES, themeFor } from './world.js';
import { PRICES } from './game.js';
import { COLOR_NAMES } from './levelgen.js';

const $ = (s) => document.querySelector(s);

export const BOOSTERS = {
  line: { name: 'Line Up', unlock: 4, desc: 'Pulls passengers who match your parked buses to the front of the line.' },
  heli: { name: 'Airlift', unlock: 7, desc: 'A helicopter lifts ANY bus straight to a bay, even if it is boxed in.' },
  bay: { name: '+1 Bay', unlock: 11, desc: 'Opens the locked fifth bay for the rest of the level.' },
};

const FEATURES = {
  6: { key: 'planters', icon: '🌳', title: 'Planters!', text: 'Planters never move. Plan your exits around them.' },
  8: { key: 'mystery', icon: '❓', title: 'Mystery Buses', text: 'Grey buses hide their color. It appears once the road in front of them is clear.' },
  13: { key: 'ice', icon: '🧊', title: 'Frozen Buses', text: 'Ice melts a bit every time a full bus leaves. Watch the number!' },
};

export const ICONS = {
  line: `<svg viewBox="0 0 48 48"><g fill="#fff"><circle cx="11" cy="14" r="4.5"/><path d="M5 34c0-7 3-12 6-12s6 5 6 12z"/><circle cx="24" cy="14" r="4.5"/><path d="M18 34c0-7 3-12 6-12s6 5 6 12z"/><circle cx="37" cy="14" r="4.5" opacity=".55"/><path d="M31 34c0-7 3-12 6-12s6 5 6 12z" opacity=".55"/></g><path d="M8 41h30l-5-4m5 4l-5 4" stroke="#fff" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  heli: `<svg viewBox="0 0 48 48"><g fill="#fff"><rect x="6" y="7" width="36" height="3.4" rx="1.7"/><rect x="22.3" y="9" width="3.4" height="6"/><path d="M13 22c0-5 5-8 11-8s12 3 12 9-5 8-12 8h-5c-4 0-6-4-6-9z"/><path d="M34 21h9l1-4h2v9h-12z"/><rect x="14" y="35" width="20" height="2.6" rx="1.3"/><rect x="18" y="30" width="2.4" height="6"/><rect x="28" y="30" width="2.4" height="6"/></g><path d="M17 20c1-2 3-3 6-3v6h-6z" fill="#7fd3ff"/></svg>`,
  bay: `<svg viewBox="0 0 48 48"><rect x="7" y="6" width="26" height="32" rx="6" fill="#fff"/><path d="M15 31V13h7a5.5 5.5 0 010 11h-7" stroke="#2f6bff" stroke-width="4" fill="none" stroke-linejoin="round"/><circle cx="36" cy="34" r="9" fill="#2fd16f" stroke="#fff" stroke-width="2.5"/><path d="M36 29.5v9M31.5 34h9" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>`,
  pause: `<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 15.5A3.5 3.5 0 1112 8.5a3.5 3.5 0 010 7zm7.4-2.5a7.7 7.7 0 000-2l2.1-1.6-2-3.5-2.5 1a7.6 7.6 0 00-1.7-1L15 3.3h-4l-.4 2.6a7.6 7.6 0 00-1.7 1l-2.5-1-2 3.5L6.6 11a7.7 7.7 0 000 2l-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.7 1.7 1l.4 2.6h4l.4-2.6c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.5z"/></svg>`,
};

export function busIcon(color, w = 46) {
  return `<svg width="${w}" viewBox="0 0 64 40"><rect x="3" y="4" width="58" height="28" rx="8" fill="${color}" stroke="rgba(0,0,0,.25)" stroke-width="2"/><rect x="9" y="9" width="10" height="9" rx="2" fill="#1e2a44"/><rect x="22" y="9" width="10" height="9" rx="2" fill="#1e2a44"/><rect x="35" y="9" width="10" height="9" rx="2" fill="#1e2a44"/><rect x="48" y="9" width="8" height="13" rx="2" fill="#1e2a44"/><circle cx="16" cy="33" r="5" fill="#23252b"/><circle cx="48" cy="33" r="5" fill="#23252b"/></svg>`;
}

export class UI {
  constructor(store, sound) {
    this.store = store;
    this.sound = sound;
    this.overlay = new Overlay($('#fx-layer'));
    this.confetti = new Confetti($('#confetti'));
    this.displayCoins = store.data.coins;
    this.titleVisible = true;
    this.modalOpen = false;
    this.hintTarget = null;
    this.tutorialStep = 0;
    this.toastTimer = null;
    this.bindStatic();
    this.renderCoins();
  }

  get data() { return this.store.data; }

  bind(game, main) {
    this.game = game;
    this.main = main;
  }

  bindStatic() {
    document.querySelectorAll('.booster').forEach((el) => {
      const b = el.dataset.b;
      el.querySelector('.b-icon').innerHTML = ICONS[b];
      el.addEventListener('click', () => { this.sound.click(); this.requestBooster(b); });
    });
    $('#btn-pause').innerHTML = ICONS.pause;
    $('#btn-pause').addEventListener('click', () => { this.sound.click(); this.showSettings(); });
    $('#heli-cancel').addEventListener('click', () => this.game.cancelHeliMode());
    $('#btn-play').addEventListener('click', () => this.closeTitle());
  }

  // ------------------------------------------------------------------ title
  showTitle() {
    const g = this.game;
    const n = g && g.n ? g.n : this.data.level;
    const theme = themeFor(n);
    const di = Math.floor((n - 1) / 10);
    // a level left half-way gets a Continue button that shows how far along it was
    const pct = g && g.resumed && g.totalPax ? Math.floor((g.boarded / g.totalPax) * 100) : 0;
    $('#btn-play').innerHTML = g && g.resumed
      ? `▶ CONTINUE<small id="title-level">Level ${n} · ${pct}% done</small>`
      : `▶ PLAY<small id="title-level">Level ${n}</small>`;
    $('#title-district').textContent = theme.name;
    $('#title-dist-fill').style.width = `${(((n - 1) % 10) / 10) * 100}%`;
    $('#title-dist-label').textContent = `District ${di + 1} · ${(n - 1) % 10}/10`;
    $('#title-buses').innerHTML = PALETTE_CSS.slice(0, 5).map((c, i) => `<span style="--d:${i * 0.15}s">${busIcon(c, 50)}</span>`).join('');
    $('#title').classList.add('show');
    this.titleVisible = true;
  }

  closeTitle() {
    this.sound.unlock();
    this.sound.click();
    $('#title').classList.remove('show');
    this.titleVisible = false;
    setTimeout(() => {
      if (!this.maybeDaily()) this.levelBanner();
    }, 250);
  }

  maybeDaily() {
    const d = this.data;
    const today = new Date().toDateString();
    if (d.daily.last === today) return false;
    const y = new Date(Date.now() - 864e5).toDateString();
    const streak = d.daily.last === y ? Math.min(7, d.daily.streak + 1) : 1;
    const rewards = [25, 35, 50, 60, 75, 100, 150];
    const amt = rewards[streak - 1];
    const days = rewards.map((r, i) => `<div class="day ${i + 1 < streak ? 'got' : i + 1 === streak ? 'now' : ''}"><small>Day ${i + 1}</small><span class="coin sm"></span><b>${r}</b></div>`).join('');
    this.modal(`
      <div class="ribbon gold">Daily Bonus</div>
      <p class="lead">Come back every day for bigger rewards!</p>
      <div class="days">${days}</div>
      <button class="btn green big" id="claim">Claim <span class="coin sm"></span> ${amt}</button>`, { cls: 'daily' });
    $('#claim').addEventListener('click', (e) => {
      d.daily = { last: today, streak };
      const r = e.target.getBoundingClientRect();
      this.flyCoins(r.left + r.width / 2, r.top, amt);
      this.store.save();
      this.closeModal();
      setTimeout(() => this.levelBanner(), 300);
    });
    return true;
  }

  // ------------------------------------------------------------------ level lifecycle
  onLevelLoaded(game) {
    const n = game.n;
    $('#lvl-num').textContent = `Level ${n}`;
    $('#lvl-tag').style.display = game.level.hard ? '' : 'none';
    document.body.classList.toggle('night', !!game.theme.night);
    document.body.classList.toggle('hard', !!game.level.hard);
    this.setProgress(game.boarded / game.totalPax);
    this.setStars(game.starCount());
    this.setRush(game.rush, false);
    this.rushEnd();
    this.renderBoosters();
    this.hideHint();
    this.hideBubble();
    this.setHeliMode(false);
    this.tutorialStep = n === 1 ? 1 : 0;
    this.playStarted = false;
    this.introChecked = false;
    if (!this.titleVisible) this.levelBanner();
  }

  levelBanner() {
    const g = this.game;
    const theme = g.theme;
    let sub = g.level.hard ? '<div class="sub hard">🔥 HARD LEVEL 🔥</div>' : `<div class="sub">${theme.name}</div>`;
    if (g.resumed && g.boarded > 0) sub = `<div class="sub">Welcome back! ${Math.floor((g.boarded / g.totalPax) * 100)}% done</div>`;
    this.banner(`<div class="big">Level ${g.n}</div>${sub}`, 1500);
    if (g.level.hard) this.sound.denied();
  }

  onPlayStart() {
    this.playStarted = true;
  }

  // called every frame while playing
  update(game, dt) {
    if (this.titleVisible || this.modalOpen) return;
    if (this.playStarted && !this.introChecked) {
      this.introChecked = true;
      if (this.checkIntros()) return;
    }
    // tutorial / idle hints
    const tut = this.tutorialStep > 0;
    const idleLimit = tut ? 0.6 : game.n <= 3 ? 4 : 9;
    if (game.idleT > idleLimit && !game.runners.length && !game.heliMode) {
      const b = game.hintBus();
      if (b && b !== this.hintTarget) this.showHint(b, tut ? this.tutorialText(b) : null);
    }
    if (this.hintTarget && this.hintTarget.state !== 'lot') this.hideHint();
    if (this.hintTarget) this.positionHint();
    // impatient passenger bubble
    if (game.stallT > 1.0 && game.persons[0]) this.showBubble(game);
    else this.hideBubble();
    // danger glow when every open bay is taken
    const open = game.bays.filter((b) => !b.locked);
    const full = open.every((b) => b.bus);
    document.body.classList.toggle('danger', full && game.stallT > 0.3);
  }

  tutorialText(b) {
    const g = this.game;
    if (g.n !== 1) return null;
    const name = (c) => `<b style="color:${PALETTE_CSS[c]}">${COLOR_NAMES[c]}</b>`;
    if (g.hintReason === 'dig') return `The ${name(g.hintFor.color)} bus is blocked! Move the ${name(b.color)} bus out of its way first.`;
    if (this.tutorialStep === 1) return `Tap the ${name(b.color)} bus. It drives to a bay and the matching passengers hop on!`;
    return `Passengers want a ${name(b.color)} bus. Tap it!`;
  }

  checkIntros() {
    const n = this.game.n;
    const d = this.data;
    for (const [k, info] of Object.entries(BOOSTERS)) {
      if (n >= info.unlock && !d.unlocked[k]) {
        d.unlocked[k] = true;
        d.boosters[k] = (d.boosters[k] || 0) + 2;
        this.store.save();
        this.renderBoosters();
        this.modal(`
          <div class="ribbon blue">New Booster!</div>
          <div class="feature-icon booster-art b-${k}">${ICONS[k]}</div>
          <h2>${info.name}</h2>
          <p class="lead">${info.desc}</p>
          <div class="gift">🎁 2 free to get you started</div>
          <button class="btn green big" data-close>Awesome!</button>`, { pause: true });
        this.sound.unlock2();
        return true;
      }
    }
    const f = FEATURES[n];
    if (f && !d.seenIntro[f.key]) {
      d.seenIntro[f.key] = true;
      this.store.save();
      this.modal(`
        <div class="ribbon purple">New Challenge!</div>
        <div class="feature-icon">${f.icon}</div>
        <h2>${f.title}</h2>
        <p class="lead">${f.text}</p>
        <button class="btn green big" data-close>Let's go!</button>`, { pause: true });
      this.sound.reveal();
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ hud pieces
  setProgress(k) {
    $('#progress-fill').style.width = `${(k * 100).toFixed(1)}%`;
    const g = this.game;
    if (g && g.totalPax) $('#pax-count').textContent = `${g.boarded}/${g.totalPax}`;
  }

  setStars(n, animate = false) {
    const stars = document.querySelectorAll('#hud-stars i');
    stars.forEach((s, i) => {
      const was = s.classList.contains('on');
      s.classList.toggle('on', i < n);
      if (animate && was && i >= n) { s.classList.remove('lost'); void s.offsetWidth; s.classList.add('lost'); }
    });
  }

  setRush(v, active) {
    $('#rush-fill').style.width = `${Math.max(0, Math.min(100, v))}%`;
    $('#rush-wrap').classList.toggle('near', !active && v > 75);
  }

  rushStart(game) {
    document.body.classList.add('rush');
    $('#rush-label').innerHTML = '⚡ RUSH HOUR · 2× COINS';
    this.banner('<div class="big rush-text">RUSH HOUR!</div><div class="sub">Faster boarding · 2× coins</div>', 1300);
    const d = this.data;
    if (d.unlocked.heli && Math.random() < 0.35) {
      d.boosters.heli++;
      this.store.save();
      this.renderBoosters();
      setTimeout(() => this.toast('🚁 Bonus: +1 Airlift!'), 1300);
    }
  }

  rushEnd() {
    document.body.classList.remove('rush');
    $('#rush-label').innerHTML = '⚡ RUSH';
  }

  renderCoins() {
    $('#coin-num').textContent = Math.round(this.displayCoins);
  }

  bumpCoins() {
    const el = $('#coin-pill');
    el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
  }

  flyCoins(x, y, n) {
    this.data.coins += n;
    this.store.save();
    const k = Math.min(n, 8);
    const per = n / k;
    this.overlay.coinBurst(x, y, $('#coin-pill'), k, () => {
      this.displayCoins = Math.min(this.data.coins, this.displayCoins + per);
      this.renderCoins();
      this.bumpCoins();
      this.sound.coin();
    });
    setTimeout(() => { this.displayCoins = this.data.coins; this.renderCoins(); }, 1400 + k * 60);
  }

  spendCoins(n) {
    this.data.coins -= n;
    this.displayCoins = this.data.coins;
    this.renderCoins();
    this.store.save();
  }

  renderBoosters() {
    const d = this.data;
    document.querySelectorAll('.booster').forEach((el) => {
      const b = el.dataset.b;
      const info = BOOSTERS[b];
      const unlocked = d.unlocked[b];
      el.classList.toggle('locked', !unlocked);
      const badge = el.querySelector('.badge');
      if (!unlocked) badge.innerHTML = `🔒 Lv ${info.unlock}`;
      else if (d.boosters[b] > 0) badge.innerHTML = `${d.boosters[b]}`;
      else badge.innerHTML = `<span class="coin xs"></span>${PRICES[b]}`;
      badge.classList.toggle('price', unlocked && !(d.boosters[b] > 0));
      if (b === 'bay' && this.game && this.game.bays) {
        el.classList.toggle('spent', !this.game.bays.some((x) => x.locked));
      }
    });
  }

  requestBooster(b) {
    const g = this.game;
    if (!g || g.state !== 'play' || this.modalOpen) return;
    const d = this.data;
    if (!d.unlocked[b]) { this.toast(`${BOOSTERS[b].name} unlocks at level ${BOOSTERS[b].unlock}`); return; }
    if (b === 'heli' && g.heliMode) { g.cancelHeliMode(); return; }
    if (b === 'bay' && !g.bays.some((x) => x.locked)) { this.toast('All bays are already open!'); return; }
    const run = () => {
      if (b === 'heli') return g.enterHeliMode();
      const ok = b === 'line' ? g.useLineUp() : g.useExtraBay();
      if (ok) this.consumeBooster(b);
      this.renderBoosters();
      return ok;
    };
    if (d.boosters[b] > 0) { run(); return; }
    if (d.coins < PRICES[b]) { this.toast('Not enough coins!'); this.bumpCoins(); this.sound.denied(); return; }
    this.modal(`
      <div class="ribbon blue">${BOOSTERS[b].name}</div>
      <div class="feature-icon booster-art b-${b}">${ICONS[b]}</div>
      <p class="lead">${BOOSTERS[b].desc}</p>
      <button class="btn green big" id="buy">Use for <span class="coin sm"></span> ${PRICES[b]}</button>
      <button class="btn ghost" data-close>Not now</button>`, { pause: true });
    $('#buy').addEventListener('click', () => {
      this.closeModal();
      this.pendingPurchase = b;
      run();
    });
  }

  // Consume one booster: inventory first, then coins (purchase already confirmed).
  consumeBooster(b) {
    const d = this.data;
    if (d.boosters[b] > 0) d.boosters[b]--;
    else if (d.coins >= PRICES[b]) this.spendCoins(PRICES[b]);
    else { this.toast('Not enough coins!'); return false; }
    this.game.usedBoosters++;
    this.pendingPurchase = null;
    this.store.save();
    this.renderBoosters();
    return true;
  }

  setHeliMode(on) {
    $('#heli-banner').classList.toggle('show', on);
    document.querySelector('.booster[data-b="heli"]').classList.toggle('active', on);
    document.body.classList.toggle('heli-mode', on);
  }

  flashBays() {
    const g = this.game;
    g.world.bayMarks.forEach((m, i) => {
      if (g.bays[i].locked) return;
      m.material.color.set(0xff4d4d);
      m.material.opacity = 0.35;
      setTimeout(() => { m.material.color.set(0xffffff); m.material.opacity = 0.06; }, 350);
    });
    const lock = g.bays.find((b) => b.locked && b.lock);
    if (lock) {
      const s = lock.lock.icon.scale;
      g.tweens.add(0.5, (k) => s.setScalar(0.85 * (1 + Math.sin(k * Math.PI * 3) * 0.25 * (1 - k))));
    }
  }

  // ------------------------------------------------------------------ hints & bubbles
  showHint(bus, text) {
    this.hintTarget = bus;
    this.game.hinted = bus;
    const h = $('#hint');
    h.classList.add('show');
    const t = $('#hint-text');
    if (text) { t.innerHTML = text; t.classList.add('show'); } else t.classList.remove('show');
    this.positionHint();
  }

  positionHint() {
    const b = this.hintTarget;
    const p = this.game.world.toScreen(new THREE.Vector3(b.x, roofY(b.len), b.z));
    const h = $('#hint');
    h.style.transform = `translate(${p.x}px, ${p.y}px)`;
  }

  hideHint() {
    if (this.hintTarget && this.tutorialStep > 0) this.tutorialStep++;
    this.hintTarget = null;
    if (this.game) this.game.hinted = null;
    $('#hint').classList.remove('show');
    $('#hint-text').classList.remove('show');
  }

  showBubble(game) {
    const f = game.persons[0];
    const pos = f.model.root.position;
    const p = game.world.toScreen(new THREE.Vector3(pos.x, 0.9, pos.z));
    const el = $('#bubble');
    const c = PALETTE_CSS[game.queue[0]];
    if (el.dataset.c !== c) { el.dataset.c = c; el.innerHTML = `<div class="bwrap">${busIcon(c, 40)}<span>?</span></div>`; }
    el.style.transform = `translate(${p.x}px, ${p.y}px)`;
    el.classList.add('show');
  }

  hideBubble() { $('#bubble').classList.remove('show'); }

  // ------------------------------------------------------------------ messages
  floatText(x, y, text, cls) { this.overlay.floatText(x, y, text, cls); }

  toast(text) {
    const el = $('#toast');
    el.innerHTML = text;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
  }

  banner(html, ms = 1400) {
    const el = $('#banner');
    el.innerHTML = html;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => el.classList.remove('show'), ms);
  }

  // ------------------------------------------------------------------ modals
  modal(html, { cls = '', pause = true } = {}) {
    const m = $('#modal');
    m.innerHTML = `<div class="card ${cls}">${html}</div>`;
    m.classList.add('show');
    this.modalOpen = true;
    if (pause && this.game) this.game.paused = true;
    m.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { this.sound.click(); this.closeModal(); }));
  }

  closeModal() {
    const m = $('#modal');
    m.classList.remove('show');
    this.modalOpen = false;
    if (this.game) this.game.paused = false;
  }

  showSettings() {
    const s = this.data.settings;
    const row = (k, label, icon) => `<label class="toggle"><span>${icon} ${label}</span><input type="checkbox" data-k="${k}" ${s[k] ? 'checked' : ''}><i></i></label>`;
    this.modal(`
      <div class="ribbon blue">Paused</div>
      ${row('sfx', 'Sound effects', '🔊')}
      ${row('music', 'Music', '🎵')}
      ${row('haptics', 'Vibration', '📳')}
      <div class="stats-line">🧍 ${this.data.totalPax || 0} passengers delivered · ⚡ ${this.data.rushes || 0} rush hours</div>
      <div class="save-line">${this.store.cloud && this.store.cloud.active ? '☁️ Progress is saved to your account' : '💾 Progress saves automatically'}</div>
      <button class="btn green big" data-close>Resume</button>
      <div class="row2">
        <button class="btn orange" id="restart">↻ Restart</button>
        <button class="btn ghost" id="reset">Reset progress</button>
      </div>`);
    document.querySelectorAll('.toggle input').forEach((inp) => inp.addEventListener('change', () => {
      s[inp.dataset.k] = inp.checked;
      this.sound.sfxOn = s.sfx;
      this.sound.setMusic(s.music);
      this.store.save();
    }));
    $('#restart').addEventListener('click', (e) => {
      // restarting throws away the saved progress on this level, so ask once more if there is any
      const btn = e.currentTarget;
      if (this.game.boarded > 0 && !btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'Tap again'; return; }
      this.closeModal();
      this.main.startLevel(this.game.n);
    });
    $('#reset').addEventListener('click', (e) => {
      if (e.target.dataset.armed) { this.closeModal(); this.main.resetProgress(); return; }
      e.target.dataset.armed = '1';
      e.target.textContent = 'Tap again to confirm';
    });
  }

  onWin(game) {
    const stars = game.starCount();
    const d = this.data;
    const prevStars = d.stars[game.n] || 0;
    d.stars[game.n] = Math.max(prevStars, stars);
    const bonus = Math.round((10 + stars * 5 + Math.floor(game.n / 5) * 2) * (game.level.hard ? 2 : 1));
    const wasLevel = game.n;
    d.level = Math.max(d.level, game.n + 1);
    d.inProgress = null;
    this.store.save(true);
    const nextTheme = themeFor(wasLevel + 1);
    const districtDone = wasLevel % 10 === 0;
    this.confetti.burst(PALETTE_CSS.concat(['#ffffff', '#ffe14a']));
    const msgs = ['Smooth ride!', 'Rush hour hero!', 'Traffic tamer!', 'Next stop: greatness!', 'Fare-ly impressive!', 'Bus-tastic!', 'Wheel deal!'];
    setTimeout(() => {
      this.modal(`
        <div class="ribbon gold">${game.level.hard ? 'HARD LEVEL CLEARED!' : 'Level Complete!'}</div>
        <div class="stars-big"><i></i><i></i><i></i></div>
        <h2>${msgs[game.n % msgs.length]}</h2>
        <div class="stats-line">🧍 ${game.totalPax} passengers · 💥 ${game.crashes} bump${game.crashes === 1 ? '' : 's'} · <span class="coin xs"></span> ${game.coinsEarned} from buses</div>
        ${stars < 3 ? '<div class="tip">Tip: 3 stars = no bumps. Think before you tap!</div>' : ''}
        <div class="reward" id="reward"><span class="coin"></span> +<b id="reward-num">0</b></div>
        ${districtDone ? `<div class="district">🏙️ District complete! Next: <b>${nextTheme.name}</b></div>` : ''}
        <button class="btn green big" id="next">Next Level ▶</button>
        <button class="btn ghost" id="replay">Replay</button>`, { cls: 'win' });
      const st = document.querySelectorAll('.stars-big i');
      st.forEach((s, i) => setTimeout(() => { if (i < stars) { s.classList.add('on'); this.sound.star(i); } }, 300 + i * 280));
      let shown = 0;
      const numEl = $('#reward-num');
      const t0 = performance.now();
      const tick = () => {
        const k = Math.min(1, (performance.now() - t0 - 900) / 600);
        if (k > 0) { shown = Math.round(bonus * k); numEl.textContent = shown; }
        if (k < 1) requestAnimationFrame(tick);
        else {
          const r = $('#reward').getBoundingClientRect();
          this.flyCoins(r.left + r.width / 2, r.top + r.height / 2, bonus);
        }
      };
      requestAnimationFrame(tick);
      $('#next').addEventListener('click', () => { this.sound.click(); this.closeModal(); this.main.startLevel(wasLevel + 1); });
      $('#replay').addEventListener('click', () => { this.sound.click(); this.closeModal(); this.main.startLevel(wasLevel); });
    }, 700);
  }

  onLose(game) {
    const d = this.data;
    const hasLock = game.bays.some((b) => b.locked);
    const lotStuck = !!game.freeBay();
    const opt = (b, label, color) => {
      if (!d.unlocked[b]) return '';
      const have = d.boosters[b] > 0;
      const can = have || d.coins >= PRICES[b];
      return `<button class="btn ${color} rescue ${can ? '' : 'disabled'}" data-r="${b}">${ICONS[b]}<span>${label}</span><em>${have ? `×${d.boosters[b]}` : `<span class="coin xs"></span>${PRICES[b]}`}</em></button>`;
    };
    const opts = [opt('line', 'Line Up', 'orange'), hasLock ? opt('bay', '+1 Bay', 'blue') : '', lotStuck ? opt('heli', 'Airlift', 'purple') : ''].join('');
    setTimeout(() => {
      this.modal(`
        <div class="ribbon red">${lotStuck ? 'Gridlock!' : 'Out of Bays!'}</div>
        <div class="lose-art">${busIcon(PALETTE_CSS[game.queue[0]], 90)}<div class="sad">😵</div></div>
        <p class="lead">${lotStuck ? 'No bus can reach the line right now.' : `Every bay is taken and nobody is waiting for those buses.`}</p>
        ${opts ? `<div class="rescues">${opts}</div><div class="small-note">Use a booster to keep going!</div>` : ''}
        <button class="btn ${opts ? 'ghost' : 'green big'}" id="retry">↻ Try again</button>`, { cls: 'lose' });
      document.querySelectorAll('.rescue').forEach((btn) => btn.addEventListener('click', () => {
        const b = btn.dataset.r;
        if (btn.classList.contains('disabled')) { this.toast('Not enough coins!'); this.sound.denied(); return; }
        this.closeModal();
        game.resumeAfterRescue();
        if (b === 'heli') { game.enterHeliMode(); return; }
        const ok = b === 'line' ? game.useLineUp() : game.useExtraBay();
        if (ok) this.consumeBooster(b);
        else game.lose();
      }));
      $('#retry').addEventListener('click', () => { this.sound.click(); this.closeModal(); this.main.startLevel(game.n); });
    }, 600);
  }
}
