import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { treeGeometries, makePlanter, busStopSign, labelTexture } from './models.js';
import { mulberry32 } from './rng.js';

export const THEMES = [
  {
    name: 'Sunny Suburbs', ground: '#86d46a', ground2: '#74c45a', asphalt: '#5a6072', lot: '#d3d8e0', plaza: '#efe3cf', plaza2: '#e2d3ba',
    curb: '#f6f6f6', sky: 0xbfe8ff, fog: 0xa6dd8c, sunColor: 0xfff0d2, sun: 2.3, hemiSky: 0xe3f4ff, hemiGround: 0x86d46a, hemi: 0.95,
    trees: 'round', foliage: ['#3fae4f', '#5cc45d', '#2f9a47', '#7fcf52'], trunk: '#8b5a3c', rope: '#e8434f',
    buildings: ['#ff9f80', '#ffd37d', '#8fd0ff', '#c7a8ff', '#ffb4c8', '#9fe6c6'], roofs: ['#e76f51', '#4d5b75', '#2a9d8f'],
  },
  {
    name: 'Beach Boulevard', ground: '#f4dea0', ground2: '#ebd08c', asphalt: '#5c6274', lot: '#e2dccd', plaza: '#fff1d6', plaza2: '#f4e1bb',
    curb: '#ffffff', sky: 0xa9ecff, fog: 0xf0dca0, sunColor: 0xfff3d9, sun: 2.4, hemiSky: 0xd8f8ff, hemiGround: 0xf4dea0, hemi: 0.95,
    trees: 'palm', foliage: ['#2fb36b', '#45c779', '#26a25e', '#5bd38a'], trunk: '#a77b4f', rope: '#1aa3c8', water: true,
    buildings: ['#ffe0a3', '#9ff0ea', '#ffc3b0', '#c8f0a0', '#ffffff', '#a9d8ff'], roofs: ['#ff7f50', '#20b2aa', '#f4a259'],
  },
  {
    name: 'Snowy Peaks', ground: '#eef4fb', ground2: '#dfe9f5', asphalt: '#5d6577', lot: '#e4e9f0', plaza: '#f7f9fc', plaza2: '#e6edf6',
    curb: '#ffffff', sky: 0xd7ecff, fog: 0xe9f1fa, sunColor: 0xf2f6ff, sun: 2.0, hemiSky: 0xeaf3ff, hemiGround: 0xdbe6f3, hemi: 1.0,
    trees: 'pine', foliage: ['#2e7d5b', '#3c8f68', '#246b4c', '#4a9b72'], trunk: '#6d4c3d', rope: '#d6334a', snow: true,
    buildings: ['#c96b5a', '#6a8caf', '#e8c07d', '#8e7cc3', '#7fb59f', '#d98c6a'], roofs: ['#ffffff', '#f4f7fb', '#e9eef5'],
  },
  {
    name: 'Neon Nights', ground: '#2f3f60', ground2: '#293857', asphalt: '#343c52', lot: '#5d6886', plaza: '#3b4766', plaza2: '#34405c',
    curb: '#8a96b8', sky: 0x141c33, fog: 0x1b2540, sunColor: 0xb4c4ff, sun: 1.7, hemiSky: 0x7487c8, hemiGround: 0x2a3555, hemi: 1.35,
    trees: 'round', foliage: ['#2b7a63', '#33907a', '#246b58', '#3aa087'], trunk: '#4d3a33', rope: '#ff3cac', night: true,
    buildings: ['#3a3f6b', '#4b3a6b', '#2f4d6b', '#5a3a5a', '#2f5a5a', '#3f3f5f'], roofs: ['#ff3cac', '#3cf2ff', '#ffe03c'],
  },
  {
    name: 'Autumn Park', ground: '#c9c06a', ground2: '#bdb35e', asphalt: '#5b5f6e', lot: '#dad6cc', plaza: '#f1e3c8', plaza2: '#e4d2b0',
    curb: '#f5f1e8', sky: 0xffe2b8, fog: 0xd8c47c, sunColor: 0xffd9a8, sun: 2.3, hemiSky: 0xffe9cc, hemiGround: 0xc9c06a, hemi: 0.95,
    trees: 'round', foliage: ['#e8742c', '#f2a33a', '#d9532b', '#f7c548'], trunk: '#7a4e35', rope: '#7a3cff',
    buildings: ['#d9a066', '#b5655d', '#e6c07b', '#8a9a5b', '#c47f5a', '#efd9a7'], roofs: ['#7a3e2a', '#5b4636', '#8f5a3c'],
  },
];

export function themeFor(level) { return THEMES[Math.floor((level - 1) / 10) % THEMES.length]; }

// ---------------------------------------------------------------------------------
function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  return t;
}

function speckle(g, w, h, base, alt, n, rMin, rMax, rng) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    g.globalAlpha = 0.25 + rng() * 0.35;
    g.fillStyle = rng() < 0.5 ? alt : base;
    const r = rMin + rng() * (rMax - rMin);
    g.beginPath(); g.arc(rng() * w, rng() * h, r, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;
}

// ---------------------------------------------------------------------------------
export class World {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.5, 300);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x88aa66, 1.1);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.radius = 3;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.envGroup = new THREE.Group();
    this.scene.add(this.envGroup);
    this.dynamic = new THREE.Group();
    this.scene.add(this.dynamic);
    this.margins = { top: 120, bottom: 120, side: 8 };
    this.shake = 0;
    this.camBase = new THREE.Vector3();
    this.camTarget = new THREE.Vector3();
    this.glows = [];
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.fit();
  }

  // ---------------------------------------------------------------- layout
  computeLayout(level) {
    const C = level.cols, R = level.rows;
    const pad = 0.85, roadW = 1.15;
    const L = {
      C, R, pad, roadW,
      lotX0: -C / 2, lotX1: C / 2, lotZ0: 0, lotZ1: R,
      xL: -C / 2 - pad, xR: C / 2 + pad, zT: -pad, zB: R + pad,
      bayW: 1.5, bayN: level.bays + level.extraBays,
    };
    L.bayX = [];
    for (let i = 0; i < L.bayN; i++) L.bayX.push((i - (L.bayN - 1) / 2) * L.bayW);
    L.bayEntryZ = L.zT - roadW / 2 - 0.02;
    L.bayLen = 4.3;
    L.bayTopZ = L.bayEntryZ - L.bayLen;
    L.exitZ = L.bayTopZ - 0.62;
    L.plazaZ1 = L.exitZ - 0.62;
    L.q0 = L.plazaZ1 - 0.42;
    L.qGap = 0.6;
    L.qRows = 3;
    L.qX = Math.max(3.4, Math.min(4.2, C / 2 + 0.5));
    L.halfW = Math.max(L.xR + roadW / 2 + 0.25, L.bayX[L.bayN - 1] + L.bayW / 2 + 0.3, L.qX + 0.45);
    L.plazaZ0 = L.q0 - L.qGap * (L.qRows - 1) - 0.55;
    L.cell = (c, r) => ({ x: L.lotX0 + c + 0.5, z: L.lotZ0 + r + 0.5 });
    L.parkZ = (len) => L.bayTopZ + 0.18 + (len - 0.2) / 2;
    L.doorPoint = (i) => ({ x: L.bayX[i] + 0.12, z: L.bayTopZ - 0.12 });
    L.queuePath = this.makeQueuePath(L);
    this.L = L;
    return L;
  }

  makeQueuePath(L) {
    const pts = [];
    const r = L.qGap / 2;
    const push = (x, z) => pts.push({ x, z });
    push(0, L.q0);
    let dir = 1, z = L.q0;
    // first row goes right from the front, then the snake alternates
    for (let row = 0; row < L.qRows; row++) {
      const xEnd = dir * L.qX;
      push(xEnd, z);
      if (row === L.qRows - 1) break;
      const cx = xEnd, cz = z - r;
      for (let k = 1; k <= 8; k++) {
        const a = (k / 8) * Math.PI;
        push(cx + dir * Math.sin(a) * r, cz + Math.cos(a) * r);
      }
      z -= L.qGap; dir = -dir;
    }
    // tail: walks in from off-screen
    push(dir * (L.qX + 12), z);
    return new Path(pts);
  }

  // ---------------------------------------------------------------- environment
  build(level, theme) {
    this.clearEnv();
    this.theme = theme;
    const L = this.computeLayout(level);
    const rng = mulberry32(level.n * 977 + 13);
    const G = this.envGroup;
    const scene = this.scene;
    scene.background = new THREE.Color(theme.sky);
    scene.fog = new THREE.Fog(theme.fog, 38, 90);
    this.hemi.color.set(theme.hemiSky); this.hemi.groundColor.set(theme.hemiGround); this.hemi.intensity = theme.hemi;
    this.sun.color.set(theme.sunColor); this.sun.intensity = theme.sun;
    const cz = (L.plazaZ0 + L.zB) / 2;
    this.sun.position.set(-7, 16, cz + 7);
    this.sun.target.position.set(0, 0, cz);
    const sc = this.sun.shadow.camera;
    const ext = Math.max(L.halfW + 2, (L.zB - L.plazaZ0) / 2 + 3);
    sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 1; sc.far = 60;
    sc.updateProjectionMatrix();

    const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...extra });
    const addMesh = (geo, material, { shadow = false, receive = true, y = 0 } = {}) => {
      const m = new THREE.Mesh(geo, material);
      m.castShadow = shadow; m.receiveShadow = receive; m.position.y += y;
      G.add(m); return m;
    };

    // ground
    const grassTex = canvasTex(256, 256, (g, w, h) => speckle(g, w, h, theme.ground, theme.ground2, 900, 1, 4, rng), [40, 40]);
    const ground = addMesh(new THREE.PlaneGeometry(220, 220), std(0xffffff, { map: grassTex }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.02, cz);

    // asphalt: ring road + bays + exit road
    const asphaltTex = canvasTex(256, 256, (g, w, h) => speckle(g, w, h, theme.asphalt, '#7a8090', 1400, 0.5, 1.6, rng), [8, 8]);
    const aMat = std(0xffffff, { map: asphaltTex, roughness: 0.95 });
    const ax0 = -L.halfW, ax1 = L.halfW, az0 = L.exitZ - 0.58, az1 = L.zB + L.roadW / 2;
    const asphalt = addMesh(new THREE.PlaneGeometry(ax1 - ax0, az1 - az0), aMat);
    asphalt.rotation.x = -Math.PI / 2; asphalt.position.set(0, 0.0, (az0 + az1) / 2);
    // exit road extends to both sides off-screen
    const exitRoad = addMesh(new THREE.PlaneGeometry(80, 1.16), aMat);
    exitRoad.rotation.x = -Math.PI / 2; exitRoad.position.set(0, 0.001, L.exitZ);

    // grass islands to the sides of the bays (between ring road and exit road)
    const bayHalf = L.bayX[L.bayN - 1] + L.bayW / 2 + 0.12;
    if (L.halfW - bayHalf > 0.2) {
      for (const s of [-1, 1]) {
        const w = L.halfW - bayHalf;
        const isl = addMesh(new RoundedBoxGeometry(w, 0.12, L.bayLen - 0.1, 2, 0.04), std(theme.ground2));
        isl.position.set(s * (bayHalf + w / 2), 0.06, L.bayEntryZ - L.bayLen / 2 - 0.02);
      }
    }

    // lot slab with painted cell grid
    const lotTex = canvasTex(64 * L.C, 64 * L.R, (g, w, h) => {
      speckle(g, w, h, theme.lot, '#ffffff', 60 * L.C * L.R, 0.5, 1.5, rng);
      g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 2;
      for (let c = 1; c < L.C; c++) { g.beginPath(); g.moveTo(c * 64, 6); g.lineTo(c * 64, h - 6); g.stroke(); }
      for (let r = 1; r < L.R; r++) { g.beginPath(); g.moveTo(6, r * 64); g.lineTo(w - 6, r * 64); g.stroke(); }
      g.strokeStyle = 'rgba(0,0,0,0.08)'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
    });
    lotTex.wrapS = lotTex.wrapT = THREE.ClampToEdgeWrapping;
    const lot = addMesh(new RoundedBoxGeometry(L.C + 0.2, 0.08, L.R + 0.2, 2, 0.05), [
      std(theme.lot), std(theme.lot), std(0xffffff, { map: lotTex }), std(theme.lot), std(theme.lot), std(theme.lot),
    ]);
    lot.position.set(0, 0.0, L.R / 2);

    // road markings
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 });
    const yellow = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.85 });
    const dashes = [];
    const dash = (x, z, horiz, len = 0.32) => {
      const g = new THREE.PlaneGeometry(horiz ? len : 0.06, horiz ? 0.06 : len);
      g.rotateX(-Math.PI / 2); g.translate(x, 0.012, z); dashes.push(g);
    };
    for (let x = L.xL + 0.6; x <= L.xR - 0.5; x += 0.7) dash(x, L.zB, true);
    for (let z = L.zT + 0.6; z <= L.zB - 0.5; z += 0.7) { dash(L.xL, z, false); dash(L.xR, z, false); }
    for (let x = -L.halfW + 0.3; x <= L.halfW; x += 0.7) dash(x, L.zT, true);
    // bay separators and stop line
    const bayLines = [];
    for (let i = 0; i <= L.bayN; i++) {
      const x = (i - L.bayN / 2) * L.bayW;
      const g = new THREE.PlaneGeometry(0.07, L.bayLen - 0.2);
      g.rotateX(-Math.PI / 2); g.translate(x, 0.012, L.bayEntryZ - L.bayLen / 2); bayLines.push(g);
    }
    const stop = new THREE.PlaneGeometry(L.bayN * L.bayW, 0.08);
    stop.rotateX(-Math.PI / 2); stop.translate(0, 0.012, L.bayTopZ + 0.08); bayLines.push(stop);
    // crosswalk
    for (let k = 0; k < 4; k++) {
      const g = new THREE.PlaneGeometry(0.14, 0.95);
      g.rotateX(-Math.PI / 2); g.translate(-0.33 + k * 0.22, 0.012, L.exitZ); dashes.push(g);
    }
    addMesh(mergeGeometries(dashes), white, { receive: false });
    addMesh(mergeGeometries(bayLines), yellow, { receive: false });

    // bay floor tint + numbers
    this.bayMarks = [];
    for (let i = 0; i < L.bayN; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(L.bayW - 0.16, L.bayLen - 0.3), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.06 }));
      m.rotation.x = -Math.PI / 2; m.position.set(L.bayX[i], 0.008, L.bayEntryZ - L.bayLen / 2);
      G.add(m); this.bayMarks.push(m);
    }

    // curbs
    const curbMat = std(theme.curb, { roughness: 0.7 });
    const curbs = [];
    const curb = (x0, z0, x1, z1) => {
      const w = Math.abs(x1 - x0) || 0.16, d = Math.abs(z1 - z0) || 0.16;
      curbs.push(new THREE.BoxGeometry(w, 0.1, d).translate((x0 + x1) / 2, 0.05, (z0 + z1) / 2));
    };
    curb(-L.halfW - 0.08, az1 + 0.08, L.halfW + 0.08, az1 + 0.08);
    curb(-L.halfW - 0.08, L.zT + L.roadW / 2, -L.halfW - 0.08, az1 + 0.08);
    curb(L.halfW + 0.08, L.zT + L.roadW / 2, L.halfW + 0.08, az1 + 0.08);
    curb(-40, L.plazaZ1 + 0.02, 40, L.plazaZ1 + 0.02);
    addMesh(mergeGeometries(curbs), curbMat, { shadow: false });

    // plaza (queue area)
    const plazaTex = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = theme.plaza; g.fillRect(0, 0, w, h);
      g.strokeStyle = theme.plaza2; g.lineWidth = 4;
      for (let y = 0; y <= h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      for (let y = 0; y < h; y += 32) for (let x = ((y / 32) % 2) * 32; x <= w; x += 64) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke(); }
    }, [14, 3]);
    const plazaD = L.plazaZ1 - L.plazaZ0 + 3.5;
    const plaza = addMesh(new THREE.BoxGeometry(60, 0.08, plazaD), [std(theme.plaza), std(theme.plaza), std(0xffffff, { map: plazaTex }), std(theme.plaza), std(theme.plaza), std(theme.plaza)]);
    plaza.position.set(0, 0.04, L.plazaZ1 - plazaD / 2);
    plazaTex.repeat.set(60 / 3.5, plazaD / 3.5);

    // queue stanchions
    this.buildStanchions(L, theme);
    const sign = busStopSign();
    sign.position.set(-0.55, 0.08, L.q0 + 0.12);
    G.add(sign);

    // trees and buildings
    this.buildScenery(L, theme, rng);

    if (theme.night) this.buildNightLights(L);
  }

  buildStanchions(L, theme) {
    const posts = [], ropes = [];
    const postGeo = new THREE.CylinderGeometry(0.03, 0.04, 0.42, 8).translate(0, 0.29, 0);
    const baseGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.03, 10).translate(0, 0.095, 0);
    const knobGeo = new THREE.SphereGeometry(0.045, 8, 6).translate(0, 0.52, 0);
    const line = (x0, x1, z) => {
      const n = Math.max(1, Math.round(Math.abs(x1 - x0) / 1.2));
      for (let i = 0; i <= n; i++) {
        const x = x0 + ((x1 - x0) * i) / n;
        posts.push([x, z]);
        if (i < n) {
          const xa = x, xb = x0 + ((x1 - x0) * (i + 1)) / n;
          const g = new THREE.CylinderGeometry(0.016, 0.016, Math.abs(xb - xa), 5);
          g.rotateZ(Math.PI / 2); g.translate((xa + xb) / 2, 0.44, z);
          ropes.push(g);
        }
      }
    };
    let dir = 1;
    for (let row = 0; row < L.qRows - 1; row++) {
      const z = L.q0 - L.qGap * (row + 0.5);
      if (dir > 0) line(-L.qX - 0.3, L.qX - 0.2, z); else line(-L.qX + 0.2, L.qX + 0.3, z);
      dir = -dir;
    }
    line(-L.qX - 0.3, L.qX + 0.3, L.q0 - L.qGap * (L.qRows - 0.5));
    const gold = new THREE.MeshStandardMaterial({ color: 0xe8c25a, metalness: 0.8, roughness: 0.3 });
    const geo = mergeGeometries([postGeo, baseGeo, knobGeo]);
    const inst = new THREE.InstancedMesh(geo, gold, posts.length);
    const m = new THREE.Matrix4();
    posts.forEach(([x, z], i) => { m.makeTranslation(x, 0, z); inst.setMatrixAt(i, m); });
    inst.castShadow = true;
    this.envGroup.add(inst);
    if (ropes.length) {
      const rope = new THREE.Mesh(mergeGeometries(ropes), new THREE.MeshStandardMaterial({ color: theme.rope, roughness: 0.6 }));
      rope.castShadow = true;
      this.envGroup.add(rope);
    }
  }

  buildScenery(L, theme, rng) {
    const spots = [];
    const free = (x, z, r) => spots.every((s) => (s.x - x) ** 2 + (s.z - z) ** 2 > (s.r + r) ** 2);
    const tryAdd = (x, z, r) => { if (free(x, z, r)) { spots.push({ x, z, r }); return true; } return false; };
    const sideX = L.halfW + 0.9;
    // sides of the lot
    for (let z = L.bayTopZ; z < L.zB + 4; z += 0.9) {
      for (const s of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const x = s * (sideX + k * 1.25 + rng() * 0.6);
          tryAdd(x, z + rng() * 0.6, 0.55);
        }
      }
    }
    // below the lot
    for (let x = -L.halfW - 4; x < L.halfW + 4; x += 1.0) {
      for (let k = 0; k < 3; k++) tryAdd(x + rng() * 0.5, L.zB + L.roadW / 2 + 1.0 + k * 1.2 + rng() * 0.5, 0.55);
    }
    const kind = theme.trees;
    const TG = treeGeometries(kind);
    const n = spots.length;
    const trunkMat = new THREE.MeshStandardMaterial({ color: theme.trunk, roughness: 0.9 });
    const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: kind !== 'palm', side: kind === 'palm' ? THREE.DoubleSide : THREE.FrontSide });
    const trunks = new THREE.InstancedMesh(TG.trunk, trunkMat, n);
    const crowns = new THREE.InstancedMesh(TG.crown, crownMat, n);
    const extra = TG.extra ? new THREE.InstancedMesh(TG.extra, new THREE.MeshStandardMaterial({ color: kind === 'pine' ? 0xffffff : 0x6b4a2b, roughness: 0.8, flatShading: true }), n) : null;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const col = new THREE.Color();
    spots.forEach((sp, i) => {
      const sc = 0.8 + rng() * 0.5;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI * 2);
      s.set(sc, sc * (0.9 + rng() * 0.25), sc);
      p.set(sp.x, 0, sp.z);
      m.compose(p, q, s);
      trunks.setMatrixAt(i, m); crowns.setMatrixAt(i, m);
      if (extra) extra.setMatrixAt(i, m);
      col.set(theme.foliage[Math.floor(rng() * theme.foliage.length)]);
      crowns.setColorAt(i, col);
    });
    for (const im of [trunks, crowns, extra]) if (im) { im.castShadow = true; im.receiveShadow = true; this.envGroup.add(im); }

    // buildings behind the plaza
    const bz = L.plazaZ0 - 1.0;
    let x = -L.halfW - 6;
    const winTex = (base, lit) => canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      for (let yy = 12; yy < h - 8; yy += 30) for (let xx = 12; xx < w - 8; xx += 30) {
        g.fillStyle = lit && rng() < 0.6 ? '#ffe9a8' : 'rgba(30,45,80,0.55)';
        g.fillRect(xx, yy, 18, 20);
      }
    });
    this.windowMats = [];
    while (x < L.halfW + 6) {
      const w = 1.6 + rng() * 1.6, h = 1.4 + rng() * 2.6, d = 1.6 + rng() * 1.0;
      const base = theme.buildings[Math.floor(rng() * theme.buildings.length)];
      const tex = winTex(base, theme.night);
      tex.repeat.set(Math.max(1, Math.round(w / 1.1)), Math.max(1, Math.round(h / 1.1)));
      const wallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex, roughness: 0.8, emissive: theme.night ? 0xffffff : 0x000000, emissiveMap: theme.night ? tex : null, emissiveIntensity: theme.night ? 0.55 : 0 });
      const roofMat = new THREE.MeshStandardMaterial({ color: theme.roofs[Math.floor(rng() * theme.roofs.length)], roughness: 0.7, emissive: theme.night ? theme.roofs[0] : 0x000000, emissiveIntensity: theme.night ? 0.25 : 0 });
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [wallMat, wallMat, roofMat, wallMat, wallMat, wallMat]);
      b.position.set(x + w / 2, h / 2, bz - d / 2 - rng() * 0.6);
      b.castShadow = true; b.receiveShadow = true;
      this.envGroup.add(b);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.12, d + 0.12), roofMat);
      cap.position.set(b.position.x, h + 0.06, b.position.z);
      this.envGroup.add(cap);
      x += w + 0.15 + rng() * 0.4;
    }

    if (theme.water) {
      const water = new THREE.Mesh(new THREE.PlaneGeometry(220, 60), new THREE.MeshStandardMaterial({ color: 0x3fc7e6, roughness: 0.2, metalness: 0.1 }));
      water.rotation.x = -Math.PI / 2;
      water.position.set(0, -0.01, L.zB + L.roadW / 2 + 5.5 + 30);
      this.envGroup.add(water);
      this.water = water;
    } else this.water = null;

    // lamp posts along the exit road
    const lampXs = [-L.halfW + 0.2, L.halfW - 0.2];
    const lamps = [];
    for (const lx of lampXs) {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.6, 8), new THREE.MeshStandardMaterial({ color: 0x4b5263, metalness: 0.5, roughness: 0.4 }));
      pole.position.y = 0.8; pole.castShadow = true;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), new THREE.MeshStandardMaterial({ color: 0xfff6d0, emissive: 0xffe9a0, emissiveIntensity: theme.night ? 2.2 : 0.3 }));
      head.position.y = 1.62;
      g.add(pole, head);
      g.position.set(lx, 0.08, L.plazaZ1 - 0.25);
      this.envGroup.add(g);
      lamps.push(g);
    }
    this.lamps = lamps;
  }

  buildNightLights(L) {
    const tex = glowTexture();
    const add = (x, y, z, s, color) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      sp.position.set(x, y, z); sp.scale.set(s, s, 1);
      this.envGroup.add(sp);
      return sp;
    };
    for (const g of this.lamps) add(g.position.x, 1.7, g.position.z, 1.6, 0xffd27a);
    // pools of light on the road
    for (const g of this.lamps) {
      const pool = new THREE.Mesh(new THREE.CircleGeometry(1.6, 24), new THREE.MeshBasicMaterial({ map: tex, color: 0xffd27a, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
      pool.rotation.x = -Math.PI / 2; pool.position.set(g.position.x, 0.02, g.position.z + 0.3);
      this.envGroup.add(pool);
    }
    // stars
    const starGeo = new THREE.BufferGeometry();
    const pts = [];
    for (let i = 0; i < 300; i++) pts.push((Math.random() - 0.5) * 120, 20 + Math.random() * 30, -40 - Math.random() * 30);
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.envGroup.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.25, sizeAttenuation: true })));
  }

  addPlanter(c, r) {
    const p = makePlanter(this.theme);
    const { x, z } = this.L.cell(c, r);
    p.position.set(x, 0.04, z);
    this.dynamic.add(p);
    return p;
  }

  clearEnv() {
    const disposeObj = (o) => {
      o.traverse((ch) => {
        if (ch.geometry && !ch.geometry.userData.shared) ch.geometry.dispose();
        if (ch.material) {
          const ms = Array.isArray(ch.material) ? ch.material : [ch.material];
          ms.forEach((mm) => { if (mm.map) mm.map.dispose(); mm.dispose(); });
        }
      });
    };
    for (const ch of [...this.envGroup.children]) { disposeObj(ch); this.envGroup.remove(ch); }
    for (const ch of [...this.dynamic.children]) this.dynamic.remove(ch);
  }

  // ---------------------------------------------------------------- camera
  fit() {
    const L = this.L;
    if (!L) return;
    const w = window.innerWidth, h = window.innerHeight;
    const { top, bottom, side } = this.margins;
    const cam = this.camera;
    const pitch = THREE.MathUtils.degToRad(w > h ? 52 : 58);
    cam.fov = w > h ? 34 : 30;
    cam.clearViewOffset();
    cam.updateProjectionMatrix();
    const xs = Math.max(L.halfW, L.qX + 0.5) + 0.1;
    const corners = [];
    for (const x of [-xs, xs]) for (const z of [L.plazaZ0 + 0.1, L.zB + L.roadW / 2 + 0.25]) for (const y of [0, 0.9]) corners.push(new THREE.Vector3(x, y, z));
    const availH = Math.max(100, h - top - bottom), availW = Math.max(100, w - side * 2);
    const ay = availH / h, ax = availW / w;
    const dir = new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch));
    const target = new THREE.Vector3(0, 0, (L.plazaZ0 + L.zB) / 2);
    const v = new THREE.Vector3();
    const measure = (d) => {
      cam.position.copy(target).addScaledVector(dir, d);
      cam.lookAt(target);
      cam.updateMatrixWorld(true);
      let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
      for (const c of corners) {
        v.copy(c).project(cam);
        minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
      }
      return { minX, maxX, minY, maxY };
    };
    let d = 30;
    for (let it = 0; it < 4; it++) {
      let lo = 4, hi = 160;
      for (let k = 0; k < 30; k++) {
        d = (lo + hi) / 2;
        const m = measure(d);
        const fits = (m.maxX - m.minX) / 2 <= ax && (m.maxY - m.minY) / 2 <= ay;
        if (fits) hi = d; else lo = d;
      }
      d = hi;
      const m = measure(d);
      const cy = (m.minY + m.maxY) / 2;
      // move target so the box is centered vertically (finite difference step)
      const t0 = target.z;
      target.z = t0 + 0.5; const m2 = measure(d); target.z = t0;
      const slope = ((m2.minY + m2.maxY) / 2 - cy) / 0.5;
      if (Math.abs(slope) > 1e-6) target.z = t0 - cy / slope;
    }
    measure(d);
    this.camBase.copy(cam.position);
    this.camTarget.copy(target);
    // shift the visible frame so the board sits between the HUD bars
    const shiftPx = (bottom - top) / 2;
    cam.setViewOffset(w, h, 0, shiftPx, w, h);
    cam.updateProjectionMatrix();
  }

  update(dt, time) {
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2.5);
      const a = this.shake * this.shake * 0.22;
      this.camera.position.set(this.camBase.x + (Math.random() - 0.5) * a, this.camBase.y + (Math.random() - 0.5) * a, this.camBase.z + (Math.random() - 0.5) * a);
    } else this.camera.position.copy(this.camBase);
    if (this.water) this.water.material.color.setHSL(0.53, 0.75, 0.55 + Math.sin(time * 0.8) * 0.02);
  }

  render() { this.renderer.render(this.scene, this.camera); }

  toScreen(pos) {
    const v = pos.clone().project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  }
}

let glowTex = null;
export function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

// ---------------------------------------------------------------------------------
// Polyline path with arc-length parametrisation.
export class Path {
  constructor(pts) {
    this.pts = pts;
    this.cum = [0];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      this.cum.push(this.cum[i - 1] + Math.hypot(b.x - a.x, b.z - a.z));
    }
    this.length = this.cum[this.cum.length - 1];
    this._i = 0;
  }
  at(s, out = { x: 0, z: 0, angle: 0 }) {
    s = Math.max(0, Math.min(this.length, s));
    let i = Math.min(this._i, this.pts.length - 2);
    while (i > 0 && this.cum[i] > s) i--;
    while (i < this.pts.length - 2 && this.cum[i + 1] < s) i++;
    this._i = i;
    const a = this.pts[i], b = this.pts[i + 1];
    const seg = this.cum[i + 1] - this.cum[i] || 1e-6;
    const t = (s - this.cum[i]) / seg;
    out.x = a.x + (b.x - a.x) * t;
    out.z = a.z + (b.z - a.z) * t;
    out.angle = Math.atan2(b.x - a.x, b.z - a.z);
    return out;
  }
}

// Turn a list of corner points into a smooth path (quadratic fillets at every corner).
export function smoothPath(points, radius = 0.6) {
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i], a = points[i - 1], b = points[i + 1];
    const da = Math.hypot(a.x - p.x, a.z - p.z), db = Math.hypot(b.x - p.x, b.z - p.z);
    if (da < 1e-4 || db < 1e-4) continue;
    const ua = { x: (a.x - p.x) / da, z: (a.z - p.z) / da }, ub = { x: (b.x - p.x) / db, z: (b.z - p.z) / db };
    const cross = ua.x * ub.z - ua.z * ub.x;
    if (Math.abs(cross) < 1e-3 && ua.x * ub.x + ua.z * ub.z < 0) { out.push(p); continue; }
    const r = Math.min(radius, da * 0.5, db * 0.5);
    const s = { x: p.x + ua.x * r, z: p.z + ua.z * r }, e = { x: p.x + ub.x * r, z: p.z + ub.z * r };
    const N = 10;
    for (let k = 0; k <= N; k++) {
      const t = k / N, it = 1 - t;
      out.push({ x: it * it * s.x + 2 * it * t * p.x + t * t * e.x, z: it * it * s.z + 2 * it * t * p.z + t * t * e.z });
    }
  }
  out.push(points[points.length - 1]);
  // densify long straight segments so heading interpolation stays smooth
  const dense = [out[0]];
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1], b = out[i];
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.ceil(d / 0.25);
    for (let k = 1; k <= n; k++) dense.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  return new Path(dense);
}
