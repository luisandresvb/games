// All sound is synthesized with WebAudio: no asset files, works offline.
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31];

export class Sound {
  constructor() {
    this.ctx = null;
    this.sfxOn = true;
    this.musicOn = true;
    this.musicTimer = null;
    this.rush = false;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4;
      this.master.connect(comp); comp.connect(this.ctx.destination);
      this.sfx = this.ctx.createGain(); this.sfx.gain.value = 0.55; this.sfx.connect(this.master);
      this.mus = this.ctx.createGain(); this.mus.gain.value = 0.0; this.mus.connect(this.master);
      this.musFilter = this.ctx.createBiquadFilter();
      this.musFilter.type = 'lowpass'; this.musFilter.frequency.value = 2400;
      this.musFilter.connect(this.mus);
      const len = this.ctx.sampleRate * 1.0;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.startMusic();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  get t() { return this.ctx.currentTime; }
  ok() { return this.ctx && this.sfxOn && this.ctx.state === 'running'; }

  tone({ f = 440, f2 = null, type = 'sine', dur = 0.15, vol = 0.3, attack = 0.005, at = 0, dest = null, q = null }) {
    const c = this.ctx, t0 = this.t + at;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = o;
    if (q) { const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = q; o.connect(fl); node = fl; }
    node.connect(g); g.connect(dest || this.sfx);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.2, vol = 0.2, type = 'bandpass', f = 1000, f2 = null, Q = 1, at = 0, dest = null }) {
    const c = this.ctx, t0 = this.t + at;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const fl = c.createBiquadFilter(); fl.type = type; fl.Q.value = Q;
    fl.frequency.setValueAtTime(f, t0);
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(fl); fl.connect(g); g.connect(dest || this.sfx);
    s.start(t0, Math.random() * 0.5); s.stop(t0 + dur + 0.05);
  }

  midi(n) { return 440 * Math.pow(2, (n - 69) / 12); }

  // passenger boards: rising pentatonic plinks with combo
  pop(combo = 0) {
    if (!this.ok()) return;
    const step = PENTA[Math.min(combo, PENTA.length - 1)];
    const f = this.midi(72 + step);
    this.tone({ f: f * 1.5, f2: f, type: 'triangle', dur: 0.09, vol: 0.22 });
    this.tone({ f: f * 2, type: 'sine', dur: 0.06, vol: 0.06, at: 0.01 });
  }
  honk() {
    if (!this.ok()) return;
    for (const [at, d] of [[0, 0.11], [0.15, 0.2]]) {
      this.tone({ f: 392, type: 'square', dur: d, vol: 0.09, at, q: 1600 });
      this.tone({ f: 494, type: 'square', dur: d, vol: 0.07, at, q: 1600 });
    }
  }
  vroom() {
    if (!this.ok()) return;
    this.tone({ f: 70, f2: 160, type: 'sawtooth', dur: 0.45, vol: 0.12, q: 600 });
    this.noise({ dur: 0.4, vol: 0.06, f: 300, f2: 1400, Q: 0.8 });
  }
  bump() {
    if (!this.ok()) return;
    this.tone({ f: 150, f2: 50, type: 'sine', dur: 0.22, vol: 0.5 });
    this.noise({ dur: 0.08, vol: 0.25, type: 'lowpass', f: 900 });
    this.tone({ f: 520, f2: 300, type: 'square', dur: 0.08, vol: 0.05, at: 0.02, q: 1200 });
  }
  denied() {
    if (!this.ok()) return;
    this.tone({ f: 220, type: 'square', dur: 0.1, vol: 0.08, q: 900 });
    this.tone({ f: 180, type: 'square', dur: 0.14, vol: 0.08, at: 0.11, q: 900 });
  }
  coin(at = 0) {
    if (!this.ok()) return;
    this.tone({ f: 1318, type: 'square', dur: 0.07, vol: 0.05, at, q: 4000 });
    this.tone({ f: 1760, type: 'square', dur: 0.16, vol: 0.05, at: at + 0.06, q: 4000 });
  }
  full() {
    if (!this.ok()) return;
    [0, 4, 7, 12].forEach((s, i) => this.tone({ f: this.midi(76 + s), type: 'triangle', dur: 0.16, vol: 0.16, at: i * 0.045 }));
  }
  reveal() {
    if (!this.ok()) return;
    [0, 7, 12, 19].forEach((s, i) => this.tone({ f: this.midi(84 + s), type: 'sine', dur: 0.2, vol: 0.09, at: i * 0.035 }));
    this.noise({ dur: 0.25, vol: 0.05, type: 'highpass', f: 5000 });
  }
  crack() {
    if (!this.ok()) return;
    this.noise({ dur: 0.12, vol: 0.25, type: 'highpass', f: 2500 });
    this.tone({ f: 1900, f2: 900, type: 'triangle', dur: 0.1, vol: 0.08 });
  }
  shatter() {
    if (!this.ok()) return;
    for (let i = 0; i < 5; i++) this.noise({ dur: 0.15, vol: 0.18, type: 'highpass', f: 3000 + i * 900, at: i * 0.03 });
    this.reveal();
  }
  click() {
    if (!this.ok()) return;
    this.tone({ f: 900, f2: 600, type: 'sine', dur: 0.05, vol: 0.15 });
  }
  whoosh() {
    if (!this.ok()) return;
    this.noise({ dur: 0.35, vol: 0.16, f: 400, f2: 3000, Q: 1.2 });
  }
  combo(level) {
    if (!this.ok()) return;
    const base = 72 + Math.min(level, 6) * 2;
    [0, 4, 7, 11, 14].forEach((s, i) => this.tone({ f: this.midi(base + s), type: 'square', dur: 0.12, vol: 0.06, at: i * 0.05, q: 3000 }));
  }
  rushStart() {
    if (!this.ok()) return;
    this.tone({ f: 200, f2: 1200, type: 'sawtooth', dur: 0.5, vol: 0.08, q: 2500 });
    [0, 4, 7, 12, 16].forEach((s, i) => this.tone({ f: this.midi(72 + s), type: 'square', dur: 0.25, vol: 0.06, at: 0.3 + i * 0.06, q: 3500 }));
  }
  win() {
    if (!this.ok()) return;
    const seq = [[60, 0], [64, 0.1], [67, 0.2], [72, 0.3], [76, 0.45], [79, 0.55], [84, 0.7]];
    seq.forEach(([n, at]) => this.tone({ f: this.midi(n), type: 'triangle', dur: 0.3, vol: 0.18, at }));
    [72, 76, 79].forEach((n) => this.tone({ f: this.midi(n), type: 'sine', dur: 1.2, vol: 0.08, at: 0.7 }));
  }
  star(i) {
    if (!this.ok()) return;
    this.tone({ f: this.midi(79 + i * 5), type: 'triangle', dur: 0.25, vol: 0.18 });
    this.tone({ f: this.midi(91 + i * 5), type: 'sine', dur: 0.3, vol: 0.06, at: 0.02 });
  }
  lose() {
    if (!this.ok()) return;
    [67, 66, 65, 62].forEach((n, i) => this.tone({ f: this.midi(n), f2: this.midi(n) * 0.97, type: 'triangle', dur: i === 3 ? 0.7 : 0.25, vol: 0.16, at: i * 0.22 }));
  }
  heli(duration = 2.2) {
    if (!this.ok()) return;
    const n = Math.floor(duration / 0.07);
    for (let i = 0; i < n; i++) {
      const env = Math.sin((i / n) * Math.PI);
      this.noise({ dur: 0.05, vol: 0.05 + 0.12 * env, type: 'lowpass', f: 500, at: i * 0.07 });
    }
  }
  unlock2() {
    if (!this.ok()) return;
    this.tone({ f: 600, f2: 900, type: 'square', dur: 0.08, vol: 0.06, q: 2000 });
    [0, 5, 9, 12].forEach((s, i) => this.tone({ f: this.midi(74 + s), type: 'triangle', dur: 0.2, vol: 0.14, at: 0.08 + i * 0.06 }));
  }

  // ---- Music: a mellow, bouncy loop (C - Am - F - G) -----------------------------
  setMusic(on) {
    this.musicOn = on;
    if (!this.ctx) return;
    this.mus.gain.setTargetAtTime(on ? 0.32 : 0, this.t, 0.3);
  }
  setRush(on) {
    this.rush = on;
    if (!this.ctx) return;
    this.musFilter.frequency.setTargetAtTime(on ? 9000 : 2400, this.t, 0.2);
  }
  startMusic() {
    const c = this.ctx;
    this.mus.gain.setTargetAtTime(this.musicOn ? 0.32 : 0, c.currentTime, 0.5);
    const chords = [[48, 55, 60, 64], [45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 59]];
    const melodyPool = [72, 74, 76, 79, 81, 84];
    let step = 0;
    let next = c.currentTime + 0.1;
    let mel = 2;
    const schedule = () => {
      const bpm = this.rush ? 132 : 108;
      const sixteenth = 60 / bpm / 4;
      while (next < c.currentTime + 0.25) {
        const bar = Math.floor(step / 16) % 4;
        const s = step % 16;
        const ch = chords[bar];
        const at = next - c.currentTime;
        if (this.musicOn) {
          if (s % 4 === 0) this.tone({ f: this.midi(ch[0] - 12), type: 'triangle', dur: sixteenth * 3.5, vol: 0.22, at, dest: this.musFilter });
          if (s === 4 || s === 12) ch.slice(1).forEach((n) => this.tone({ f: this.midi(n), type: 'sine', dur: sixteenth * 2, vol: 0.05, at, dest: this.musFilter }));
          if (s % 2 === 0) this.noise({ dur: 0.03, vol: s % 4 === 2 ? 0.05 : 0.025, type: 'highpass', f: 7000, at, dest: this.musFilter });
          if (s === 8) this.noise({ dur: 0.09, vol: 0.06, type: 'bandpass', f: 1800, Q: 0.7, at, dest: this.musFilter });
          if ((s === 0 || s === 3 || s === 6 || s === 10 || s === 14) && Math.random() < 0.8) {
            mel = Math.max(0, Math.min(melodyPool.length - 1, mel + Math.floor(Math.random() * 3) - 1));
            this.tone({ f: this.midi(melodyPool[mel]), type: 'triangle', dur: sixteenth * 1.8, vol: 0.06, at, dest: this.musFilter });
          }
        }
        next += sixteenth;
        step++;
      }
    };
    this.musicTimer = setInterval(schedule, 60);
  }
}
