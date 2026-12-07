import * as THREE from 'three';
import { generateLevel, probeExit, cellsOf, buildOcc, DV, EMPTY, COLOR_NAMES, isHoriz } from './levelgen.js';
import { makeBus, makePerson, setPersonColor, setBusColor, addMystery, addIce, setIceCount, PALETTE, makeHeli, roofY, labelTexture } from './models.js';
import { smoothPath, themeFor, glowTexture } from './world.js';
import { Particles, Tweens, ease } from './fx.js';

const HEADING = [Math.PI, Math.PI / 2, 0, -Math.PI / 2]; // N E S W
const SPACING = 0.44;
const PERSON_SCALE = 1.3;
const MAX_PEOPLE = 54;
export const PRICES = { line: 100, heli: 120, bay: 90 };

const lerpAngle = (a, b, t) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};

export class Game {
  constructor(world, sound, ui, store) {
    this.world = world;
    this.sound = sound;
    this.ui = ui;
    this.store = store; // { data, save() }
    this.tweens = new Tweens();
    this.raycaster = new THREE.Raycaster();
    this.time = 0;
    this.state = 'idle';
    this.paused = false;
    const scene = world.scene;
    this.confetti3d = new Particles(scene, { geometry: new THREE.BoxGeometry(1, 0.15, 0.6), max: 500, gravity: -10, material: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, side: THREE.DoubleSide }) });
    this.puffs = new Particles(scene, { geometry: new THREE.IcosahedronGeometry(1, 1), max: 220, gravity: 0.6, material: new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x9aa0aa, transparent: true, opacity: 0.8, depthWrite: false }) });
    this.sparks = new Particles(scene, { geometry: new THREE.OctahedronGeometry(1, 0), max: 260, gravity: -6, material: new THREE.MeshBasicMaterial({ color: 0xffffff }) });
    this.shards = new Particles(scene, { geometry: new THREE.TetrahedronGeometry(1, 0), max: 200, gravity: -12, material: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, transparent: true, opacity: 0.8 }) });
  }

  get data() { return this.store.data; }

  // ------------------------------------------------------------------ level setup
  // Load level n, optionally restoring a saved snapshot of it. Returns true when the snapshot was used.
  load(n, snap = null) {
    this.tweens.clear();
    [this.confetti3d, this.puffs, this.sparks, this.shards].forEach((p) => p.clear());
    if (this.heli) { this.world.scene.remove(this.heli.root); this.heli = null; }
    this.n = n;
    this.level = generateLevel(n);
    const lv = this.level;
    const saved = snap && this.validSnapshot(snap, lv) ? snap : null;
    this.theme = themeFor(n);
    this.world.build(this.level, this.theme);
    this.L = this.world.L;
    this.buses = lv.vehicles.map((v) => this.spawnBus(v));
    this.planters = lv.obstacles.map(([c, r]) => ({ c, r, model: this.world.addPlanter(c, r), wob: null }));
    this.bays = this.L.bayX.map((x, i) => ({ i, x, locked: saved ? !!saved.locked[i] : i >= lv.bays, bus: null, lock: null }));
    this.bays.forEach((b) => b.locked && this.makeLock(b));
    this.queue = (saved ? saved.queue : lv.queue).slice();
    this.totalPax = lv.queue.length;
    this.persons = [];
    this.runners = [];
    this.boarded = saved ? saved.boarded : 0;
    this.crashes = saved ? saved.crashes : 0;
    this.coinsEarned = saved ? saved.coinsEarned : 0;
    this.boardTimer = 0;
    this.lastBoard = -10;
    this.lastFull = -10;
    this.chain = 0;
    this.streak = 0;
    this.rush = saved ? Math.max(0, Math.min(95, saved.rush)) : 0;
    this.rushActive = false;
    this.rushTime = 0;
    this.stuckT = 0;
    this.stallT = 0;
    this.idleT = 0;
    this.heliMode = false;
    this.endT = 0;
    this.usedBoosters = saved ? saved.usedBoosters : 0;
    this.dirty = false;
    this.saveT = 0;
    this.resumed = !!saved;
    if (saved) this.applySnapshot(saved);
    this.occ = buildOcc(this.buses.filter((b) => b.state === 'lot').map((b) => b.v), lv.obstacles, lv.cols, lv.rows);
    this.fillPeople(true);
    this.world.resize();
    this.state = 'intro';
    this.introAnim();
    // a fresh start (restart, retry, next level) replaces whatever was saved mid-level
    if (!saved && this.data.inProgress) { this.data.inProgress = null; this.store.save(); }
    this.ui.onLevelLoaded(this);
    return !!saved;
  }

  // ------------------------------------------------------------------ save & resume
  // A compact description of the board that load() can rebuild. Moving pieces are settled:
  // buses on their way to a bay are parked, passengers on their way to a bus are seated,
  // and a bus that is full but hasn't driven off yet leaves right after the level resumes.
  snapshot() {
    const riding = new Map();
    for (const r of this.runners) riding.set(r.bus, (riding.get(r.bus) || 0) + 1);
    const docked = this.buses
      .filter((b) => ['docked', 'full', 'toBay', 'heli'].includes(b.state))
      .sort((a, b) => (a.state === 'toBay' || a.state === 'heli' ? 1e9 : a.arriveT) - (b.state === 'toBay' || b.state === 'heli' ? 1e9 : b.arriveT));
    const buses = this.buses.map((b) => {
      if (b.state === 'lot' || b.state === 'busy') return { s: 'lot', i: b.ice > 0 ? b.ice : 0, h: b.hidden ? 1 : 0 };
      if (docked.includes(b)) return { s: 'dock', b: b.bay, f: b.reserved, a: docked.indexOf(b) };
      return { s: 'gone' };
    });
    return {
      v: 1,
      n: this.n,
      sig: this.signature(this.level),
      t: Date.now(),
      queue: this.queue.slice(),
      buses,
      locked: this.bays.map((b) => b.locked),
      boarded: this.boarded + this.runners.length,
      crashes: this.crashes,
      coinsEarned: this.coinsEarned,
      usedBoosters: this.usedBoosters,
      rush: Math.round(this.rushActive ? 60 : this.rush),
    };
  }

  signature(lv) {
    let h = 5381;
    const s = lv.vehicles.map((v) => `${v.len}${v.dir}${v.c},${v.r}${v.color}${v.seats}${v.ice}${v.mystery ? 1 : 0}`).join('|') + `#${lv.queue.length}`;
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  // Only restore a snapshot that matches this level exactly and can still be finished.
  validSnapshot(s, lv) {
    try {
      if (!s || s.v !== 1 || s.n !== lv.n || s.sig !== this.signature(lv)) return false;
      if (!Array.isArray(s.queue) || !Array.isArray(s.buses) || !Array.isArray(s.locked)) return false;
      const nb = lv.bays + lv.extraBays;
      if (s.buses.length !== lv.vehicles.length || s.locked.length !== nb) return false;
      const int = (x) => Number.isInteger(x) && x >= 0;
      if (![s.boarded, s.crashes, s.coinsEarned, s.usedBoosters].every(int) || typeof s.rush !== 'number') return false;
      if (s.boarded + s.queue.length !== lv.queue.length) return false;
      if (s.locked.slice(0, lv.bays).some(Boolean)) return false;
      // every waiting passenger needs a seat of their color, and every seat a passenger
      const need = new Map();
      for (const c of s.queue) { if (!int(c) || c >= lv.colors) return false; need.set(c, (need.get(c) || 0) + 1); }
      const bays = new Set();
      for (let i = 0; i < s.buses.length; i++) {
        const o = s.buses[i], v = lv.vehicles[i];
        if (!o || !['lot', 'dock', 'gone'].includes(o.s)) return false;
        let free = 0;
        if (o.s === 'lot') { if (!int(o.i)) return false; free = v.seats; }
        if (o.s === 'dock') {
          if (!int(o.b) || o.b >= nb || s.locked[o.b] || bays.has(o.b) || !int(o.f) || o.f > v.seats || !int(o.a)) return false;
          bays.add(o.b);
          free = v.seats - o.f;
        }
        if (free) need.set(v.color, (need.get(v.color) || 0) - free);
      }
      return [...need.values()].every((x) => x === 0);
    } catch (e) {
      return false;
    }
  }

  applySnapshot(s) {
    const t0 = this.time - 1000;
    this.buses.forEach((b, i) => {
      const o = s.buses[i];
      if (o.s === 'lot') {
        if (b.ice !== o.i) { b.ice = o.i; if (b.ice > 0) setIceCount(b.model, b.ice); else this.removeIce(b); }
        if (b.hidden && !o.h) this.unhide(b);
        return;
      }
      b.ice = 0;
      this.removeIce(b);
      this.unhide(b);
      if (o.s === 'gone') {
        b.state = 'gone';
        this.world.dynamic.remove(b.model.root);
        return;
      }
      const bay = this.bays[o.b];
      bay.bus = b;
      b.bay = o.b;
      b.state = 'docked';
      b.x = bay.x; b.z = this.L.parkZ(b.len); b.angle = Math.PI;
      b.filled = b.reserved = o.f;
      b.arriveT = t0 + o.a;
      for (let k = 0; k < o.f; k++) if (b.model.seatMeshes[k]) b.model.seatMeshes[k].visible = true;
      b.model.root.position.set(b.x, 0, b.z);
      b.model.root.rotation.y = b.angle;
    });
  }

  // reveal a mystery bus without any fanfare (used when restoring)
  unhide(b) {
    if (!b.hidden) return;
    b.hidden = false;
    setBusColor(b.model, PALETTE[b.color]);
    if (b.model.mystery) { b.model.rig.remove(b.model.mystery); b.model.mystery = null; }
    b.model.parts.sockets.visible = true;
  }

  removeIce(b) {
    if (!b.model.ice) return;
    b.model.rig.remove(b.model.ice.mesh);
    b.model.rig.remove(b.model.ice.sprite);
    b.model.ice = null;
  }

  // Write the current board into the save (local right away, account copy shortly after).
  saveProgress() {
    this.dirty = false;
    this.saveT = 0;
    if (!this.level || !(this.state === 'play' || this.state === 'lost')) return;
    this.data.inProgress = this.snapshot();
    this.store.save();
  }

  busCenter(v) {
    const L = this.L;
    return isHoriz(v.dir)
      ? { x: L.lotX0 + v.c + v.len / 2, z: L.lotZ0 + v.r + 0.5 }
      : { x: L.lotX0 + v.c + 0.5, z: L.lotZ0 + v.r + v.len / 2 };
  }

  spawnBus(v) {
    const mystery = v.mystery;
    const model = makeBus(v.len, PALETTE[v.color]);
    if (mystery) addMystery(model);
    if (v.ice) addIce(model, v.ice);
    const p = this.busCenter(v);
    const bus = {
      v, id: v.id, len: v.len, seats: v.seats, color: v.color, dir: v.dir,
      model, state: 'lot', x: p.x, z: p.z, y: 0, angle: HEADING[v.dir],
      path: null, s: 0, speed: 0, bay: -1, filled: 0, reserved: 0, arriveT: 0,
      hidden: mystery, ice: v.ice, wob: null, squash: 0, roll: 0, pitch: 0, hop: 0,
    };
    model.root.position.set(p.x, 0, p.z);
    model.root.rotation.y = bus.angle;
    // keep the "?" upright on screen whichever way the bus faces
    if (model.mystery) model.mystery.children.forEach((m) => (m.rotation.z = -bus.angle));
    if (this.theme.night) this.addHeadlights(model, v.len);
    model.hit.userData.bus = bus;
    this.world.dynamic.add(model.root);
    return bus;
  }

  addHeadlights(model, len) {
    const tex = glowTexture();
    const L = len - 0.2;
    for (const side of [-1, 1]) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xfff1c0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      sp.scale.set(0.45, 0.45, 1);
      sp.position.set(side * 0.25, 0.3, L / 2 + 0.06);
      model.rig.add(sp);
    }
    // soft beam on the road
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.3), new THREE.MeshBasicMaterial({ map: tex, color: 0xffe7a0, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(0, 0.03, L / 2 + 0.6);
    model.rig.add(beam);
  }

  makeLock(bay) {
    const L = this.L;
    const g = new THREE.Group();
    const c = document.createElement('canvas');
    c.width = 128; c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = '#ffd23f'; x.fillRect(0, 0, 128, 256);
    x.fillStyle = '#2b2f3a';
    for (let i = -256; i < 256; i += 44) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 22, 0); x.lineTo(i + 22 + 256, 256); x.lineTo(i + 256, 256); x.closePath(); x.fill(); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(L.bayW - 0.22, L.bayLen - 0.4), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.5 }));
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = 0.015;
    g.add(plane);
    const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture('🔒', { bg: 'rgba(255,255,255,0.95)', circle: true, stroke: null, fg: '#333' }), depthTest: false }));
    icon.scale.set(0.85, 0.85, 1); icon.position.set(0, 0.7, -0.25);
    icon.renderOrder = 12;
    g.add(icon);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(L.bayW, 1, L.bayLen), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = 0.5; hit.userData.bay = bay;
    g.add(hit);
    g.position.set(bay.x, 0, L.bayEntryZ - L.bayLen / 2);
    this.world.dynamic.add(g);
    bay.lock = { group: g, hit, icon };
  }

  introAnim() {
    const order = this.buses.filter((b) => b.state !== 'gone').sort((a, b) => (a.v.r + a.v.c * 0.5) - (b.v.r + b.v.c * 0.5));
    order.forEach((b, i) => {
      b.y = 6;
      b.model.root.position.y = 6;
      this.tweens.add(0.45, (k) => { b.y = 6 * (1 - k); }, {
        delay: 0.15 + i * 0.035, ease: ease.inCubic,
        done: () => {
          b.y = 0; b.squash = 1;
          this.puffs.emit({ x: b.x, y: 0.1, z: b.z, count: 4, colors: [0xffffff], speed: 1.5, up: 0.6, life: 0.5, size: 0.12, grow: 1 });
        },
      });
    });
    this.planters.forEach((p, i) => {
      p.model.scale.setScalar(0.01);
      this.tweens.add(0.4, (k) => p.model.scale.setScalar(Math.max(0.01, k)), { delay: 0.2 + i * 0.05, ease: ease.outBack });
    });
    this.persons.forEach((p, i) => {
      p.model.root.scale.setScalar(0.01);
      this.tweens.add(0.3, (k) => p.model.root.scale.setScalar(Math.max(0.01, k) * PERSON_SCALE), { delay: 0.1 + i * 0.012, ease: ease.outBack });
    });
    const total = 0.15 + order.length * 0.035 + 0.5;
    this.tweens.add(total, () => {}, {
      done: () => {
        this.state = 'play';
        this.revealCheck(true);
        // a bus that filled up just before the player left gets its send-off now
        for (const b of this.buses) if (b.state === 'docked' && b.filled >= b.seats) this.busFull(b);
        this.ui.onPlayStart(this);
      },
    });
  }

  // ------------------------------------------------------------------ people
  fillPeople(initial = false) {
    const path = this.L.queuePath;
    while (this.persons.length < MAX_PEOPLE && this.persons.length < this.queue.length) {
      const i = this.persons.length;
      const color = this.queue[i];
      const pm = makePerson(PALETTE[color]);
      pm.root.scale.setScalar(PERSON_SCALE);
      const last = this.persons[i - 1];
      const s = initial ? i * SPACING : Math.max(i * SPACING, last ? last.s + SPACING : 0, path.length - 11.5);
      const person = { model: pm, s, color, phase: Math.random() * 6, hopT: 0 };
      this.persons.push(person);
      this.world.dynamic.add(pm.root);
      this.placePerson(person, 0);
    }
  }

  placePerson(p, dt) {
    const pt = this.L.queuePath.at(p.s);
    p.model.root.position.set(pt.x, 0.08, pt.z);
    p.model.root.rotation.y = pt.angle + Math.PI;
  }

  updatePeople(dt) {
    const path = this.L.queuePath;
    for (let i = 0; i < this.persons.length; i++) {
      const p = this.persons[i];
      const target = i * SPACING;
      const d = p.s - target;
      let moving = false;
      if (d > 0.001) {
        const step = Math.min(d, (this.rushActive ? 7 : 5) * dt);
        p.s -= step; p.phase += step * 16; moving = true;
      }
      const pt = path.at(p.s);
      const r = p.model.root;
      r.position.x = pt.x; r.position.z = pt.z;
      r.rotation.y = lerpAngle(r.rotation.y, pt.angle + Math.PI, Math.min(1, dt * 14));
      const rig = p.model.rig;
      if (moving) {
        rig.position.y = Math.abs(Math.sin(p.phase)) * 0.06;
        rig.rotation.z = Math.sin(p.phase) * 0.12;
      } else {
        p.phase += dt * 3;
        rig.position.y *= 0.8;
        rig.rotation.z *= 0.8;
        rig.scale.y = 1 + Math.sin(p.phase + i) * 0.02;
      }
      if (p.hopT > 0) {
        p.hopT = Math.max(0, p.hopT - dt);
        rig.position.y = Math.sin((1 - p.hopT / 0.35) * Math.PI) * 0.35;
      }
      p.ready = i === 0 && p.s < 0.02;
    }
    // impatience: front person jumps when nobody can take them
    if (this.persons[0] && this.stallT > 1.2 && this.state === 'play') {
      const f = this.persons[0];
      const k = (this.time * 2.2) % 1;
      f.model.rig.position.y = k < 0.35 ? Math.sin((k / 0.35) * Math.PI) * 0.14 : 0;
    }
    // runners heading to their bus
    for (const r of this.runners) {
      r.t += dt;
      const root = r.p.model.root;
      if (r.phase === 'run') {
        r.s += (this.rushActive ? 13 : 10) * dt;
        const pt = r.path.at(r.s);
        root.position.x = pt.x; root.position.z = pt.z;
        root.rotation.y = pt.angle;
        r.p.phase += dt * 30;
        r.p.model.rig.position.y = Math.abs(Math.sin(r.p.phase)) * 0.07;
        if (r.s >= r.path.length) { r.phase = 'hop'; r.t = 0; r.from = root.position.clone(); }
      } else {
        const k = Math.min(1, r.t / 0.13);
        const bus = r.bus;
        const h = (bus.len - 0.2) / 2 - 0.15;
        const tx = bus.x + Math.sin(bus.angle) * h, tz = bus.z + Math.cos(bus.angle) * h;
        root.position.x = r.from.x + (tx - r.from.x) * k;
        root.position.z = r.from.z + (tz - r.from.z) * k;
        root.position.y = 0.08 + Math.sin(k * Math.PI) * 0.45;
        root.scale.setScalar((1 - k * 0.7) * PERSON_SCALE);
        if (k >= 1) r.done = true;
      }
    }
    const done = this.runners.filter((r) => r.done);
    if (done.length) {
      this.runners = this.runners.filter((r) => !r.done);
      done.forEach((r) => this.land(r));
    }
  }

  findTarget(color) {
    let best = null;
    for (const b of this.buses) {
      if (b.state !== 'docked' || b.color !== color || b.reserved >= b.seats) continue;
      if (!best || b.arriveT < best.arriveT) best = b;
    }
    return best;
  }

  tryBoard(dt) {
    this.boardTimer -= dt;
    const front = this.persons[0];
    if (!front || !this.queue.length) { this.stallT = 0; return; }
    const target = this.findTarget(this.queue[0]);
    if (!target) { this.stallT += dt; return; }
    this.stallT = 0;
    if (this.boardTimer > 0 || !front.ready) return;
    this.boardTimer = this.rushActive ? 0.055 : 0.085;
    this.persons.shift();
    this.queue.shift();
    target.reserved++;
    this.dirty = true;
    const from = front.model.root.position;
    const door = this.L.doorPoint(target.bay);
    const path = smoothPath([{ x: from.x, z: from.z }, { x: from.x, z: this.L.exitZ + 0.2 }, door], 0.5);
    this.runners.push({ p: front, bus: target, seat: target.reserved - 1, path, s: 0, t: 0, phase: 'run' });
    front.model.rig.rotation.z = 0;
    this.fillPeople();
  }

  land(r) {
    const bus = r.bus;
    this.world.dynamic.remove(r.p.model.root);
    const seat = bus.model.seatMeshes[r.seat];
    if (seat) {
      seat.visible = true;
      seat.scale.setScalar(0.01);
      this.tweens.add(0.28, (k) => seat.scale.setScalar(Math.max(0.01, k)), { ease: ease.outBack });
    }
    bus.filled++;
    this.dirty = true;
    bus.squash = Math.max(bus.squash, 0.35);
    this.boarded++;
    this.data.totalPax = (this.data.totalPax || 0) + 1;
    // streak: quick consecutive boardings climb the scale
    this.streak = this.time - this.lastBoard < 0.6 ? this.streak + 1 : 0;
    this.lastBoard = this.time;
    this.sound.pop(this.streak % 14);
    if (this.rushActive) this.sparks.emit({ x: bus.x, y: roofY(bus.len) + 0.1, z: bus.z, count: 2, colors: [0xffd84a, 0xffffff], speed: 1.2, up: 2.5, life: 0.5, size: 0.04 });
    this.addRush(this.rushActive ? 0 : 0.85);
    this.ui.setProgress(this.boarded / this.totalPax);
    if (bus.filled >= bus.seats) this.busFull(bus);
  }

  // ------------------------------------------------------------------ buses
  freeBay() {
    let best = null;
    for (const b of this.bays) {
      if (b.locked || b.bus) continue;
      if (!best || Math.abs(b.x) < Math.abs(best.x) - 0.01 || (Math.abs(Math.abs(b.x) - Math.abs(best.x)) < 0.01 && b.x < best.x)) best = b;
    }
    return best;
  }

  onTap(clientX, clientY) {
    if (this.state !== 'play' || this.paused) return;
    this.idleT = 0;
    this.ui.hideHint();
    const ndc = new THREE.Vector2((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.world.camera);
    const targets = this.buses.filter((b) => b.state === 'lot' || b.state === 'busy').map((b) => b.model.hit);
    for (const b of this.bays) if (b.lock) targets.push(b.lock.hit);
    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length) {
      const o = hits[0].object;
      if (o.userData.bus) this.tapBus(o.userData.bus);
      else if (o.userData.bay) this.ui.requestBooster('bay');
      return;
    }
    // forgiving fallback: nearest bus footprint to the tapped ground point
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.6);
    const pt = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(plane, pt)) {
      let best = null, bd = 0.55;
      for (const b of this.buses) {
        if (b.state !== 'lot') continue;
        const dx = pt.x - b.x, dz = pt.z - b.z;
        const ca = Math.cos(b.angle), sa = Math.sin(b.angle);
        const lx = dx * ca - dz * sa, lz = dx * sa + dz * ca;
        const ex = Math.max(0, Math.abs(lx) - 0.4), ez = Math.max(0, Math.abs(lz) - (b.len - 0.2) / 2);
        const d = Math.hypot(ex, ez);
        if (d < bd) { bd = d; best = b; }
      }
      if (best) this.tapBus(best);
    }
  }

  tapBus(bus) {
    if (bus.state !== 'lot') return;
    if (this.heliMode) { this.startHeli(bus); return; }
    if (bus.ice > 0) {
      this.sound.denied();
      bus.wob = { t: 0, lx: 1, lz: 0, amp: 0.08 };
      this.ui.toast(`❄️ Frozen! Thaws after ${bus.ice} more bus${bus.ice > 1 ? 'es' : ''} leave`);
      this.haptic(15);
      return;
    }
    const probe = probeExit(bus.v, this.occ, this.level.cols, this.level.rows);
    if (!probe.free) { this.bump(bus, probe); return; }
    const bay = this.freeBay();
    if (!bay) {
      this.sound.denied();
      bus.wob = { t: 0, lx: 0, lz: 1, amp: 0.06 };
      this.ui.toast('All bays are full!');
      this.ui.flashBays();
      this.haptic(15);
      return;
    }
    this.dispatch(bus, bay);
  }

  clearCells(bus) {
    for (const [c, r] of cellsOf(bus.v)) this.occ[r * this.level.cols + c] = EMPTY;
  }

  dispatch(bus, bay) {
    this.dirty = true;
    this.clearCells(bus);
    bus.state = 'toBay';
    bay.bus = bus;
    bus.bay = bay.i;
    bus.path = this.routeToBay(bus, bay);
    bus.s = 0; bus.speed = 2;
    this.sound.vroom();
    this.haptic(8);
    this.puffs.emit({ x: bus.x - Math.sin(bus.angle) * bus.len * 0.5, y: 0.15, z: bus.z - Math.cos(bus.angle) * bus.len * 0.5, count: 5, colors: [0xffffff, 0xe8edf5], speed: 1.2, up: 0.5, life: 0.6, size: 0.1, grow: 1.5 });
    this.revealCheck();
  }

  routeToBay(bus, bay) {
    const L = this.L;
    const P = { x: bus.x, z: bus.z };
    let E, side;
    switch (bus.dir) {
      case 0: E = { x: P.x, z: L.zT }; side = 0; break;
      case 1: E = { x: L.xR, z: P.z }; side = 1; break;
      case 2: E = { x: P.x, z: L.zB }; side = 2; break;
      default: E = { x: L.xL, z: P.z }; side = 3;
    }
    const W = L.xR - L.xL, H = L.zB - L.zT, per = 2 * W + 2 * H;
    const param = (pt, sd) => [pt.x - L.xL, W + (pt.z - L.zT), W + H + (L.xR - pt.x), 2 * W + H + (L.zB - pt.z)][sd];
    const corners = [{ p: 0, x: L.xL, z: L.zT }, { p: W, x: L.xR, z: L.zT }, { p: W + H, x: L.xR, z: L.zB }, { p: 2 * W + H, x: L.xL, z: L.zB }];
    const bx = Math.max(L.xL + 0.3, Math.min(L.xR - 0.3, bay.x));
    const T = { x: bx, z: L.zT };
    const pE = param(E, side), pT = param(T, 0);
    const cw = (pT - pE + per) % per, ccw = per - cw;
    let mids;
    if (cw <= ccw) mids = corners.map((c) => ({ ...c, rel: (c.p - pE + per) % per })).filter((c) => c.rel > 1e-3 && c.rel < cw - 1e-3).sort((a, b) => a.rel - b.rel);
    else mids = corners.map((c) => ({ ...c, rel: (pE - c.p + per) % per })).filter((c) => c.rel > 1e-3 && c.rel < ccw - 1e-3).sort((a, b) => a.rel - b.rel);
    const pts = [P, E, ...mids.map((c) => ({ x: c.x, z: c.z })), T];
    if (Math.abs(bx - bay.x) > 0.01) pts.push({ x: bay.x, z: L.zT - 0.3 });
    pts.push({ x: bay.x, z: L.bayEntryZ }, { x: bay.x, z: L.parkZ(bus.len) });
    return smoothPath(pts, 0.65);
  }

  routeAway(bus) {
    const L = this.L;
    const side = bus.x < -0.01 ? -1 : 1;
    return smoothPath([{ x: bus.x, z: bus.z }, { x: bus.x, z: L.exitZ }, { x: side * 22, z: L.exitZ }], 0.6);
  }

  bump(bus, probe) {
    bus.state = 'busy';
    this.crashes++;
    this.dirty = true;
    this.ui.setStars(this.starCount(), true);
    const [dx, dz] = DV[bus.dir];
    const dist = probe.dist + 0.17;
    const x0 = bus.x, z0 = bus.z;
    const tOut = Math.max(0.07, dist / 14);
    this.tweens.add(tOut, (k) => { bus.x = x0 + dx * dist * k; bus.z = z0 + dz * dist * k; }, {
      ease: ease.inCubic,
      done: () => {
        this.sound.bump();
        this.haptic([20, 30, 20]);
        this.world.shake = 0.55;
        bus.squash = 0.8;
        const cx = bus.x + dx * (bus.len / 2), cz = bus.z + dz * (bus.len / 2);
        this.puffs.emit({ x: cx, y: 0.35, z: cz, count: 6, colors: [0xffffff], speed: 2, up: 1, life: 0.45, size: 0.09, grow: 1 });
        this.sparks.emit({ x: cx, y: 0.45, z: cz, count: 8, colors: [0xffe14a, 0xffffff, 0xff9a3c], speed: 3.5, up: 2.5, life: 0.4, size: 0.05 });
        const sp = this.world.toScreen(new THREE.Vector3(cx, 0.8, cz));
        this.ui.floatText(sp.x, sp.y, ['BONK!', 'OOPS!', 'BUMP!'][this.crashes % 3], 'bonk');
        // wobble whatever we hit
        const o = probe.blocker;
        let target = null;
        if (o >= 0) target = this.buses.find((b) => b.id === o);
        if (target) {
          const ca = Math.cos(-target.angle), sa = Math.sin(-target.angle);
          target.wob = { t: 0, lx: dx * ca + dz * sa, lz: -dx * sa + dz * ca, amp: 0.2 };
        } else {
          const pl = this.planters.find((p) => p.c === probe.cell[0] && p.r === probe.cell[1]);
          if (pl) pl.wob = { t: 0, lx: dx, lz: dz };
        }
        this.addRush(-22);
        this.tweens.add(0.32, (k) => { bus.x = x0 + dx * dist * (1 - k); bus.z = z0 + dz * dist * (1 - k); }, {
          ease: ease.outCubic,
          done: () => { bus.x = x0; bus.z = z0; bus.state = 'lot'; },
        });
      },
    });
  }

  busFull(bus) {
    bus.state = 'full';
    this.tweens.add(0.22, () => {}, {
      done: () => {
        const top = new THREE.Vector3(bus.x, roofY(bus.len) + 0.3, bus.z);
        this.confetti3d.emit({ x: bus.x, y: roofY(bus.len) + 0.2, z: bus.z, count: 26, colors: [PALETTE[bus.color], 0xffffff, 0xffe14a], speed: 2.6, up: 5, life: 1.2, size: 0.1, drag: 2.5 });
        this.sound.full();
        setTimeout(() => this.sound.honk(), 120);
        this.haptic(12);
        bus.squash = 1;
        // chain combos: buses filled in quick succession
        this.chain = this.time - this.lastFull < 3.0 ? this.chain + 1 : 1;
        this.lastFull = this.time;
        let coins = this.rushActive ? 2 : 1;
        const sp = this.world.toScreen(top);
        if (this.chain >= 2) {
          coins += this.chain - 1;
          const words = ['', '', 'DOUBLE!', 'TRIPLE!', 'MEGA!', 'ULTRA!', 'INSANE!'];
          this.ui.floatText(sp.x, sp.y - 30, `${words[Math.min(this.chain, 6)]} x${this.chain}`, 'combo');
          this.sound.combo(this.chain);
        } else this.ui.floatText(sp.x, sp.y - 10, 'FULL!', 'full');
        this.earn(coins, sp);
        this.addRush(this.rushActive ? 0 : 3.5);
        this.depart(bus);
      },
    });
  }

  depart(bus) {
    const bay = this.bays[bus.bay];
    if (bay && bay.bus === bus) bay.bus = null;
    bus.state = 'leaving';
    this.dirty = true;
    bus.path = this.routeAway(bus);
    bus.s = 0; bus.speed = 1;
    this.thawAll();
  }

  thawAll() {
    for (const b of this.buses) {
      if (b.state !== 'lot' || b.ice <= 0) continue;
      b.ice--;
      if (b.ice > 0) {
        setIceCount(b.model, b.ice);
        this.sound.crack();
        b.wob = { t: 0, lx: 0.5, lz: 0.5, amp: 0.06 };
        this.shards.emit({ x: b.x, y: 0.8, z: b.z, count: 5, colors: [0xbdefff, 0xffffff], speed: 2, up: 3, life: 0.6, size: 0.06 });
      } else {
        this.sound.shatter();
        this.removeIce(b);
        b.squash = 1;
        this.shards.emit({ x: b.x, y: 0.6, z: b.z, count: 30, colors: [0xbdefff, 0xffffff, 0x8fdcff], speed: 3.5, up: 4.5, life: 0.9, size: 0.1 });
        const sp = this.world.toScreen(new THREE.Vector3(b.x, 1, b.z));
        this.ui.floatText(sp.x, sp.y, 'THAWED!', 'ice');
      }
    }
  }

  revealCheck(silent = false) {
    for (const b of this.buses) {
      if (!b.hidden || b.state !== 'lot') continue;
      if (probeExit(b.v, this.occ, this.level.cols, this.level.rows).free) this.reveal(b, silent);
    }
  }

  reveal(b, silent = false) {
    b.hidden = false;
    setBusColor(b.model, PALETTE[b.color]);
    if (b.model.mystery) { b.model.rig.remove(b.model.mystery); b.model.mystery = null; }
    b.model.parts.sockets.visible = true;
    b.hop = 1; b.squash = 0.6;
    this.sparks.emit({ x: b.x, y: 0.9, z: b.z, count: 14, colors: [PALETTE[b.color], 0xffffff], speed: 2.5, up: 3, life: 0.6, size: 0.06 });
    if (!silent) this.sound.reveal();
  }

  // ------------------------------------------------------------------ boosters
  useLineUp() {
    const need = new Map();
    for (const b of this.buses) {
      if (['docked', 'toBay', 'heli'].includes(b.state)) need.set(b.color, (need.get(b.color) || 0) + b.seats - b.reserved);
    }
    if (!need.size) { this.ui.toast('Park a bus first!'); return false; }
    const front = [], rest = [];
    for (const c of this.queue) {
      if ((need.get(c) || 0) > 0) { front.push(c); need.set(c, need.get(c) - 1); } else rest.push(c);
    }
    const next = front.concat(rest);
    if (next.every((c, i) => c === this.queue[i])) { this.ui.toast('The line is already in order!'); return false; }
    this.queue = next;
    this.dirty = true;
    this.sound.whoosh();
    this.persons.forEach((p, i) => {
      if (p.color !== this.queue[i]) {
        p.color = this.queue[i];
        p.hopT = 0.35;
        setTimeout(() => {
          if (!p.model) return;
          setPersonColor(p.model, PALETTE[p.color]);
          const pos = p.model.root.position;
          this.sparks.emit({ x: pos.x, y: 0.5, z: pos.z, count: 3, colors: [PALETTE[p.color], 0xffffff], speed: 1, up: 1.5, life: 0.4, size: 0.04 });
        }, 120 + i * 8);
      }
    });
    this.stuckT = 0;
    return true;
  }

  useExtraBay() {
    const bay = this.bays.find((b) => b.locked);
    if (!bay) { this.ui.toast('All bays are already open!'); return false; }
    bay.locked = false;
    this.dirty = true;
    const lock = bay.lock;
    bay.lock = null;
    this.sound.unlock2();
    this.tweens.add(0.35, (k) => lock.group.scale.setScalar(Math.max(0.01, 1 - k)), { ease: ease.inCubic, done: () => this.world.dynamic.remove(lock.group) });
    this.sparks.emit({ x: bay.x, y: 0.5, z: this.L.bayEntryZ - this.L.bayLen / 2, count: 30, colors: [0xffd23f, 0xffffff, 0x5be37d], speed: 3, up: 4, life: 0.8, size: 0.07, spread: 6 });
    this.stuckT = 0;
    return true;
  }

  enterHeliMode() {
    if (!this.buses.some((b) => b.state === 'lot' && b.ice <= 0)) { this.ui.toast('No bus to lift!'); return false; }
    if (!this.freeBay()) { this.ui.toast('Free a bay first!'); return false; }
    this.heliMode = true;
    this.ui.setHeliMode(true);
    return true;
  }

  cancelHeliMode() { this.heliMode = false; this.ui.setHeliMode(false); }

  startHeli(bus) {
    if (bus.ice > 0) { this.ui.toast('Too frozen to lift!'); this.sound.denied(); return; }
    const bay = this.freeBay();
    if (!bay) { this.ui.toast('All bays are full!'); this.cancelHeliMode(); return; }
    if (!this.ui.consumeBooster('heli')) { this.cancelHeliMode(); return; }
    this.heliMode = false;
    this.ui.setHeliMode(false);
    this.clearCells(bus);
    if (bus.hidden) this.reveal(bus);
    bus.state = 'heli';
    this.dirty = true;
    bay.bus = bus; bus.bay = bay.i;
    this.revealCheck();
    const heli = makeHeli();
    this.heli = heli;
    this.world.scene.add(heli.root);
    const H = 3.4, hang = 1.55;
    const start = new THREE.Vector3(bus.x + 9, 7, bus.z - 7);
    const over = new THREE.Vector3(bus.x, H, bus.z);
    const dest = new THREE.Vector3(bay.x, H, this.L.parkZ(bus.len));
    heli.root.position.copy(start);
    heli.root.lookAt(over.x, start.y, over.z);
    this.sound.heli(2.4);
    const a0 = bus.angle;
    const seq = [
      [0.55, (k) => { heli.root.position.lerpVectors(start, over, k); }, ease.outCubic],
      [0.35, (k) => {
        heli.cable.visible = true;
        heli.cable.scale.y = hang * k + 0.05; heli.cable.position.y = -0.5 - (hang * k) / 2;
        bus.y = Math.max(0, (k - 0.5) * 2) * (H - hang - 1.2);
      }, ease.inOut],
      [0.7, (k) => {
        heli.root.position.lerpVectors(over, dest, k);
        heli.root.position.y = H + Math.sin(k * Math.PI) * 0.8;
        bus.x = heli.root.position.x; bus.z = heli.root.position.z;
        bus.y = heli.root.position.y - hang - 1.2 + 0.0;
        bus.angle = lerpAngle(a0, Math.PI, k);
        heli.root.rotation.z = Math.sin(k * Math.PI) * 0.25;
      }, ease.inOut],
      [0.35, (k) => {
        bus.y = (dest.y - hang - 1.2) * (1 - k);
        heli.cable.scale.y = hang + k * 0.8; heli.cable.position.y = -0.5 - (hang + k * 0.8) / 2;
      }, ease.inCubic],
      [0.6, (k) => {
        heli.cable.visible = k < 0.2;
        heli.root.position.set(dest.x - k * 10, H + k * 6, dest.z - k * 8);
      }, ease.inCubic],
    ];
    let delay = 0;
    seq.forEach(([d, fn, e], i) => {
      this.tweens.add(d, fn, {
        delay, ease: e,
        done: () => {
          if (i === 3) {
            bus.y = 0; bus.x = dest.x; bus.z = dest.z; bus.angle = Math.PI;
            bus.squash = 1;
            this.puffs.emit({ x: bus.x, y: 0.1, z: bus.z, count: 8, colors: [0xffffff], speed: 2, up: 0.6, life: 0.6, size: 0.12, grow: 1.5 });
            this.arrive(bus);
          }
          if (i === 4) { this.world.scene.remove(heli.root); if (this.heli === heli) this.heli = null; }
        },
      });
      delay += d;
    });
  }

  arrive(bus) {
    bus.state = 'docked';
    this.dirty = true;
    bus.arriveT = this.time;
    bus.squash = Math.max(bus.squash, 0.7);
    bus.speed = 0;
  }

  // ------------------------------------------------------------------ rush
  addRush(v) {
    if (this.rushActive) return;
    this.rush = Math.max(0, Math.min(100, this.rush + v));
    if (this.rush >= 100) this.startRush();
    this.ui.setRush(this.rush, false);
  }

  startRush() {
    this.rushActive = true;
    this.rushTime = 7;
    this.data.rushes = (this.data.rushes || 0) + 1;
    this.sound.rushStart();
    this.sound.setRush(true);
    this.haptic([30, 40, 30]);
    this.ui.rushStart(this);
  }

  // ------------------------------------------------------------------ economy & feedback
  earn(n, sp) {
    this.coinsEarned += n;
    this.ui.flyCoins(sp.x, sp.y, n);
  }

  haptic(p) {
    if (this.data.settings.haptics && navigator.vibrate) { try { navigator.vibrate(p); } catch (e) { /* unsupported */ } }
  }

  starCount() { return this.crashes === 0 ? 3 : this.crashes <= 2 ? 2 : 1; }

  // Suggest a move like a helpful friend: the bus the line needs, or whatever is in its way.
  hintBus() {
    const { cols, rows } = this.level;
    const isFree = (b) => probeExit(b.v, this.occ, cols, rows);
    const lot = this.buses.filter((b) => b.state === 'lot' && b.ice <= 0 && isFree(b).free);
    this.hintReason = null;
    if (!lot.length || !this.freeBay()) return null;
    const covered = new Map();
    for (const b of this.buses) {
      if (['docked', 'toBay', 'heli'].includes(b.state)) covered.set(b.color, (covered.get(b.color) || 0) + b.seats - b.reserved);
    }
    let need = null;
    for (const c of this.queue) {
      if ((covered.get(c) || 0) > 0) { covered.set(c, covered.get(c) - 1); continue; }
      need = c; break;
    }
    if (need === null) return null;
    const direct = lot.find((b) => !b.hidden && b.color === need);
    if (direct) { this.hintReason = 'match'; return direct; }
    // dig towards the nearest bus of the needed color
    for (const w of this.buses.filter((b) => b.state === 'lot' && !b.hidden && b.color === need)) {
      let cur = w;
      for (let d = 0; d < 30; d++) {
        const p = isFree(cur);
        if (p.free) { if (cur !== w && cur.ice <= 0) { this.hintReason = 'dig'; this.hintFor = w; return cur; } break; }
        if (p.blocker < 0) break;
        cur = this.buses.find((b) => b.id === p.blocker);
        if (!cur) break;
      }
    }
    return null;
  }

  // ------------------------------------------------------------------ main update
  update(dt) {
    if (this.paused) return;
    this.time += dt;
    this.tweens.update(dt);
    [this.confetti3d, this.puffs, this.sparks, this.shards].forEach((p) => p.update(dt));
    if (this.heli) { this.heli.rotor.rotation.y += dt * 40; this.heli.tailRotor.rotation.x += dt * 50; }
    if (!this.buses) return;

    for (const b of this.buses) this.updateBus(b, dt);
    for (const p of this.planters) {
      if (!p.wob) continue;
      p.wob.t += dt;
      const a = Math.sin(p.wob.t * 24) * Math.exp(-p.wob.t * 5) * 0.25;
      p.model.rotation.x = p.wob.lz * a; p.model.rotation.z = -p.wob.lx * a;
      if (p.wob.t > 1.2) { p.wob = null; p.model.rotation.set(0, 0, 0); }
    }
    this.updatePeople(dt);

    if (this.state === 'play') {
      this.tryBoard(dt);
      if (this.rushActive) {
        this.rushTime -= dt;
        this.ui.setRush((this.rushTime / 7) * 100, true);
        if (this.rushTime <= 0) {
          this.rushActive = false; this.rush = 0;
          this.sound.setRush(false);
          this.ui.rushEnd();
        }
      } else if (this.time - this.lastBoard > 2.5 && this.rush > 0) {
        this.rush = Math.max(0, this.rush - dt * 5);
        this.ui.setRush(this.rush, false);
      }
      this.idleT += dt;
      this.checkEnd(dt);
      this.ui.update(this, dt);
      this.saveT += dt;
      if (this.dirty && this.saveT > 0.8 && this.state === 'play') this.saveProgress();
    }
  }

  updateBus(b, dt) {
    const root = b.model.root, rig = b.model.rig;
    if (b.state === 'toBay' || b.state === 'leaving') {
      const vmax = b.state === 'leaving' ? 15 : (this.rushActive ? 17 : 14);
      const remaining = b.path.length - b.s;
      const vStop = b.state === 'leaving' ? vmax : Math.sqrt(2 * 26 * Math.max(0, remaining)) + 0.8;
      const prev = b.speed;
      b.speed = Math.min(vmax, b.speed + 30 * dt, vStop);
      b.s = Math.min(b.path.length, b.s + b.speed * dt);
      const pt = b.path.at(b.s);
      const oldAngle = b.angle;
      b.x = pt.x; b.z = pt.z;
      b.angle = lerpAngle(b.angle, pt.angle, Math.min(1, dt * 22));
      let dA = b.angle - oldAngle;
      while (dA > Math.PI) dA -= Math.PI * 2;
      while (dA < -Math.PI) dA += Math.PI * 2;
      b.roll += (THREE.MathUtils.clamp((-dA / Math.max(dt, 1e-3)) * 0.035, -0.13, 0.13) - b.roll) * Math.min(1, dt * 10);
      b.pitch += (THREE.MathUtils.clamp(-(b.speed - prev) / Math.max(dt, 1e-3) * 0.0025, -0.06, 0.06) - b.pitch) * Math.min(1, dt * 8);
      if (b.s >= b.path.length - 1e-4) {
        if (b.state === 'toBay') { this.arrive(b); b.angle = Math.PI; }
        else { b.state = 'gone'; this.world.dynamic.remove(root); }
      }
      // exhaust puffs
      if (Math.random() < dt * 14) {
        this.puffs.emit({ x: b.x - Math.sin(b.angle) * b.len * 0.5, y: 0.18, z: b.z - Math.cos(b.angle) * b.len * 0.5, count: 1, colors: [0xffffff, 0xeef2f8], speed: 0.4, up: 0.4, life: 0.5, size: 0.07, grow: 2 });
      }
    } else {
      b.roll *= Math.exp(-dt * 8);
      b.pitch *= Math.exp(-dt * 8);
    }
    root.position.set(b.x, b.y, b.z);
    root.rotation.y = b.angle;
    // squash & stretch
    if (b.squash > 0) b.squash = Math.max(0, b.squash - dt * 3.2);
    const sq = Math.sin(b.squash * Math.PI * 2.5) * b.squash * 0.12;
    rig.scale.set(1 + sq * 0.6, 1 - sq, 1 + sq * 0.3);
    if (b.hop > 0) { b.hop = Math.max(0, b.hop - dt * 3); rig.position.y = Math.sin((1 - b.hop) * Math.PI) * 0.4; } else rig.position.y = 0;
    let rx = b.pitch, rz = b.roll;
    if (b.wob) {
      b.wob.t += dt;
      const a = Math.sin(b.wob.t * 26) * Math.exp(-b.wob.t * 6) * b.wob.amp;
      rx += b.wob.lz * a; rz += -b.wob.lx * a;
      if (b.wob.t > 1) b.wob = null;
    }
    // hint pulse
    if (b === this.hinted && b.state === 'lot') { const k = Math.sin(this.time * 8); rig.position.y = Math.max(0, k) * 0.12; }
    // waiting buses breathe a little when they are the one the line needs
    rig.rotation.set(rx, 0, rz);
    if (b.state === 'docked' && b.filled < b.seats && this.queue.length && this.queue[0] === b.color && b.reserved < b.seats) {
      rig.scale.y *= 1 + Math.sin(this.time * 10) * 0.01;
    }
  }

  checkEnd(dt) {
    const busy = this.runners.length || this.buses.some((b) => ['toBay', 'heli', 'busy', 'full'].includes(b.state));
    if (!this.queue.length && !this.runners.length) {
      if (!this.buses.some((b) => ['docked', 'full', 'toBay', 'heli'].includes(b.state))) {
        this.endT += dt;
        if (this.endT > 0.6) this.win();
      }
      return;
    }
    if (busy || this.heliMode) { this.stuckT = 0; return; }
    if (this.findTarget(this.queue[0])) { this.stuckT = 0; return; }
    if (this.freeBay()) {
      const canMove = this.buses.some((b) => b.state === 'lot' && b.ice <= 0 && probeExit(b.v, this.occ, this.level.cols, this.level.rows).free);
      if (canMove) { this.stuckT = 0; return; }
    }
    this.stuckT += dt;
    if (this.stuckT > 0.9) this.lose();
  }

  win() {
    if (this.state !== 'play') return;
    this.state = 'won';
    if (this.rushActive) { this.rushActive = false; this.sound.setRush(false); this.ui.rushEnd(); }
    this.sound.win();
    this.haptic([30, 50, 30, 50, 60]);
    this.ui.onWin(this);
  }

  lose() {
    if (this.state !== 'play') return;
    this.state = 'lost';
    this.saveProgress();
    this.sound.lose();
    this.haptic([60, 40, 90]);
    this.ui.onLose(this);
  }

  resumeAfterRescue() {
    this.state = 'play';
    this.stuckT = 0;
  }
}

export { COLOR_NAMES };
