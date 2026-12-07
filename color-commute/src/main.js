import { World } from './world.js';
import { Game } from './game.js';
import { Sound } from './audio.js';
import { UI } from './ui.js';
import { Cloud } from './cloud.js';
import * as storage from './storage.js';

const cloud = new Cloud();
const store = {
  data: storage.load(),
  cloud,
  save(now = false) {
    this.data.savedAt = Date.now();
    storage.save(this.data);
    cloud.push(this.data, now);
  },
};
const sound = new Sound();
sound.sfxOn = store.data.settings.sfx;
sound.musicOn = store.data.settings.music;

const canvas = document.getElementById('scene');
const world = new World(canvas);
const ui = new UI(store, sound);
const game = new Game(world, sound, ui, store);

function layoutMargins() {
  const top = document.getElementById('hud-top').getBoundingClientRect().bottom + 6;
  const bottom = window.innerHeight - document.getElementById('hud-bottom').getBoundingClientRect().top + 6;
  world.margins = { top, bottom, side: 6 };
}

const main = {
  startLevel(n, snap = null) {
    layoutMargins();
    return game.load(n, snap);
  },
  // Pick up exactly where the player left off: the level they were in the middle of, else their next level.
  resume() {
    const d = store.data;
    const ip = d.inProgress;
    if (ip && Number.isInteger(ip.n) && ip.n >= 1 && ip.n <= d.level && main.startLevel(ip.n, ip)) return;
    main.startLevel(d.level);
  },
  resetProgress() {
    store.data = storage.reset();
    store.save(true);
    ui.displayCoins = store.data.coins;
    ui.renderCoins();
    main.startLevel(1);
  },
};
ui.bind(game, main);

window.addEventListener('resize', () => { layoutMargins(); world.resize(); });
canvas.addEventListener('pointerdown', (e) => {
  sound.unlock();
  game.onTap(e.clientX, e.clientY);
});
// iOS only starts audio inside a real gesture; unlock() is cheap and idempotent
for (const ev of ['pointerdown', 'touchend', 'click']) document.addEventListener(ev, () => sound.unlock(), { passive: true });

// Save the instant the player switches away or closes the page, so nothing is ever lost.
function persistNow() {
  if (game.dirty) game.saveProgress();
  store.save(true);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    persistNow();
    if (sound.ctx) sound.ctx.suspend();
  } else if (sound.ctx) sound.ctx.resume();
});
window.addEventListener('pagehide', persistNow);
// stop iOS double-tap zoom and long-press menus inside the game
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
document.addEventListener('contextmenu', (e) => e.preventDefault());

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!document.hidden) {
    game.update(dt);
    world.update(dt, now / 1000);
    world.render();
  }
  requestAnimationFrame(frame);
}

main.resume();
ui.showTitle();
requestAnimationFrame(frame);

// Inside the Claude artifact viewer, bring in the save kept on the player's account.
cloud.connect().then((remote) => {
  if (remote === null) return; // no account storage here: this device's save is the save
  if (game.dirty) game.saveProgress();
  const local = store.data;
  const { data, from } = storage.merge(local, remote);
  store.data = data;
  cloud.start();
  const same = (a, b) => JSON.stringify({ ...a, savedAt: 0 }) === JSON.stringify({ ...b, savedAt: 0 });
  if (!same(data, local)) {
    storage.save(data);
    sound.sfxOn = data.settings.sfx;
    sound.setMusic(data.settings.music);
    ui.displayCoins = data.coins;
    ui.renderCoins();
    ui.renderBoosters();
    // the account copy is further along (another device, or cleared browser data): jump to it
    const ip = data.inProgress;
    const target = ip && ip.n <= data.level ? ip.n : data.level;
    const moved = game.n !== target || JSON.stringify(ip) !== JSON.stringify(local.inProgress);
    if (from === 'remote' && moved && game.state !== 'won' && !ui.modalOpen) {
      main.resume();
      if (ui.titleVisible) ui.showTitle();
      else ui.toast('☁️ Picked up your saved progress');
    }
  }
  store.save(); // bring the account copy up to date
});

window.__cc = { game, world, ui, store, main, sound, cloud };
