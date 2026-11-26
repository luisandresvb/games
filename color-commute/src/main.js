import { World } from './world.js';
import { Game } from './game.js';
import { Sound } from './audio.js';
import { UI } from './ui.js';
import * as storage from './storage.js';

const store = { data: storage.load(), save() { storage.save(this.data); } };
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
  startLevel(n) {
    layoutMargins();
    game.load(n);
  },
  resetProgress() {
    store.data = storage.reset();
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
document.addEventListener('visibilitychange', () => {
  if (document.hidden && sound.ctx) sound.ctx.suspend();
  else if (!document.hidden && sound.ctx) sound.ctx.resume();
});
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

main.startLevel(store.data.level);
ui.showTitle();
requestAnimationFrame(frame);

window.__cc = { game, world, ui, store, main, sound };
