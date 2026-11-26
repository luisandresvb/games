import * as THREE from 'three';

// GPU-cheap particle bursts: one InstancedMesh per particle kind.
export class Particles {
  constructor(scene, { geometry, max = 400, gravity = -9, material = null, shadow = false }) {
    this.mat = material || new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
    this.mesh = new THREE.InstancedMesh(geometry, this.mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.mesh.count = 0;
    this.max = max;
    this.gravity = gravity;
    this.items = [];
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.s = new THREE.Vector3();
    this.p = new THREE.Vector3();
    this.c = new THREE.Color();
    // make sure instanceColor exists
    this.mesh.setColorAt(0, this.c.set(0xffffff));
    scene.add(this.mesh);
  }
  emit({ x, y, z, count = 12, colors = [0xffffff], speed = 3, up = 3, life = 0.8, size = 0.08, spread = 1, drag = 1.5, grow = 0 }) {
    for (let i = 0; i < count; i++) {
      if (this.items.length >= this.max) this.items.shift();
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.6);
      this.items.push({
        x: x + (Math.random() - 0.5) * 0.2 * spread, y, z: z + (Math.random() - 0.5) * 0.2 * spread,
        vx: Math.cos(a) * sp, vy: up * (0.5 + Math.random() * 0.8), vz: Math.sin(a) * sp,
        rx: Math.random() * 6, ry: Math.random() * 6, vr: (Math.random() - 0.5) * 14,
        life, t: 0, size: size * (0.6 + Math.random() * 0.7), grow, drag,
        color: colors[Math.floor(Math.random() * colors.length)],
      });
    }
  }
  update(dt) {
    let n = 0;
    const keep = [];
    for (const it of this.items) {
      it.t += dt;
      if (it.t >= it.life) continue;
      it.vy += this.gravity * dt;
      const dr = Math.exp(-it.drag * dt);
      it.vx *= dr; it.vz *= dr;
      it.x += it.vx * dt; it.y += it.vy * dt; it.z += it.vz * dt;
      if (it.y < 0.03) { it.y = 0.03; it.vy *= -0.3; it.vx *= 0.6; it.vz *= 0.6; }
      it.rx += it.vr * dt; it.ry += it.vr * 0.7 * dt;
      const k = it.t / it.life;
      const sc = it.size * (1 + it.grow * k) * (k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1);
      this.e.set(it.rx, it.ry, 0);
      this.q.setFromEuler(this.e);
      this.s.set(sc, sc, sc);
      this.p.set(it.x, it.y, it.z);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n, this.c.set(it.color));
      n++;
      keep.push(it);
    }
    this.items = keep;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  clear() { this.items = []; this.mesh.count = 0; }
}

// ------------------------------------------------------------------ DOM effects
export class Overlay {
  constructor(root) {
    this.root = root;
  }
  floatText(x, y, text, cls = '') {
    const el = document.createElement('div');
    el.className = 'float-text ' + cls;
    el.textContent = text;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    this.root.appendChild(el);
    setTimeout(() => el.remove(), 1400);
    return el;
  }
  // coins flying from a screen point to the coin counter
  coinBurst(x, y, targetEl, n, onEach) {
    const r = targetEl.getBoundingClientRect();
    const tx = r.left + 16, ty = r.top + r.height / 2;
    for (let i = 0; i < n; i++) {
      const el = document.createElement('div');
      el.className = 'fly-coin';
      el.style.left = x + 'px'; el.style.top = y + 'px';
      this.root.appendChild(el);
      const dx = (Math.random() - 0.5) * 90, dy = -30 - Math.random() * 60;
      const delay = i * 55;
      el.animate([
        { transform: 'translate(-50%,-50%) scale(0.4)', opacity: 0 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1.1)`, opacity: 1, offset: 0.3 },
        { transform: `translate(calc(-50% + ${tx - x}px), calc(-50% + ${ty - y}px)) scale(0.7)`, opacity: 1 },
      ], { duration: 750, delay, easing: 'cubic-bezier(.5,0,.6,1)', fill: 'forwards' });
      setTimeout(() => { el.remove(); onEach && onEach(i); }, 750 + delay);
    }
  }
}

// Win-screen confetti on a 2D canvas
export class Confetti {
  constructor(canvas) {
    this.cv = canvas;
    this.g = canvas.getContext('2d');
    this.parts = [];
    this.running = false;
  }
  burst(colors, n = 160) {
    const w = (this.cv.width = window.innerWidth * devicePixelRatio);
    this.cv.height = window.innerHeight * devicePixelRatio;
    for (let i = 0; i < n; i++) {
      const fromLeft = i % 2 === 0;
      this.parts.push({
        x: fromLeft ? 0 : w, y: this.cv.height * (0.55 + Math.random() * 0.2),
        vx: (fromLeft ? 1 : -1) * (6 + Math.random() * 12) * devicePixelRatio,
        vy: -(12 + Math.random() * 14) * devicePixelRatio,
        r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
        w: (6 + Math.random() * 6) * devicePixelRatio, h: (10 + Math.random() * 8) * devicePixelRatio,
        c: colors[i % colors.length], t: 0,
      });
    }
    if (!this.running) { this.running = true; this.last = performance.now(); requestAnimationFrame(() => this.tick()); }
  }
  tick() {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000) * 60;
    this.last = now;
    const g = this.g;
    g.clearRect(0, 0, this.cv.width, this.cv.height);
    this.parts = this.parts.filter((p) => p.y < this.cv.height + 40 && p.t < 400);
    for (const p of this.parts) {
      p.t += dt;
      p.vy += 0.45 * dt * devicePixelRatio; p.vx *= Math.pow(0.985, dt); p.vy *= Math.pow(0.99, dt);
      p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      g.save(); g.translate(p.x, p.y); g.rotate(p.r);
      g.scale(1, Math.cos(p.t * 0.15));
      g.fillStyle = p.c; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      g.restore();
    }
    if (this.parts.length) requestAnimationFrame(() => this.tick());
    else { this.running = false; g.clearRect(0, 0, this.cv.width, this.cv.height); }
  }
}

// ------------------------------------------------------------------ tiny tween helper
export class Tweens {
  constructor() { this.list = []; }
  add(duration, fn, { delay = 0, ease = (t) => t, done = null } = {}) {
    const tw = { t: -delay, duration, fn, ease, done, dead: false };
    this.list.push(tw);
    return tw;
  }
  update(dt) {
    const cur = this.list;
    this.list = []; // tweens added from callbacks land here and run next frame
    for (const tw of cur) {
      if (tw.dead) continue;
      tw.t += dt;
      if (tw.t < 0) { this.list.push(tw); continue; }
      const k = Math.min(1, tw.t / tw.duration);
      tw.fn(tw.ease(k), k);
      if (k >= 1) { tw.dead = true; tw.done && tw.done(); }
      else this.list.push(tw);
    }
  }
  clear() { this.list = []; }
}

export const ease = {
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inCubic: (t) => t * t * t,
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  outElastic: (t) => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
};
