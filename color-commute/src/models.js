import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const PALETTE = [0xff4757, 0x3d7bff, 0x2ed167, 0xffc72c, 0xa35cff, 0xff8a24, 0xff5cc8, 0x14cfc0];
export const PALETTE_CSS = PALETTE.map((c) => '#' + c.toString(16).padStart(6, '0'));
export const MYSTERY = 0xb3b9c6;

export const BUS_W = 0.8;
export const busLen = (len) => len - 0.2;
export const busH = (len) => ({ 2: 0.6, 3: 0.66, 4: 0.72 }[len]);
export const CLEAR = 0.12; // ground clearance
export const roofY = (len) => CLEAR + busH(len) + 0.04;

const geoCache = new Map();
const matCache = new Map();

function cached(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}

export function mat(key, make) {
  if (!matCache.has(key)) matCache.set(key, make());
  return matCache.get(key);
}

const shade = (hex, k) => {
  const c = new THREE.Color(hex);
  const hsl = {}; c.getHSL(hsl);
  if (k > 0) c.setHSL(hsl.h, Math.min(1, hsl.s * 0.95), Math.min(0.92, hsl.l + (1 - hsl.l) * k));
  else c.setHSL(hsl.h, Math.min(1, hsl.s * 1.05), hsl.l * (1 + k));
  return c;
};

export function busMaterials(hex) {
  return mat('bus' + hex, () => ({
    body: new THREE.MeshStandardMaterial({ color: hex, roughness: 0.38, metalness: 0.0 }),
    roof: new THREE.MeshStandardMaterial({ color: shade(hex, 0.2), roughness: 0.5 }),
    skirt: new THREE.MeshStandardMaterial({ color: shade(hex, -0.42), roughness: 0.6 }),
    socket: new THREE.MeshStandardMaterial({ color: shade(hex, -0.55), roughness: 0.8 }),
  }));
}

export const sharedMats = {
  glass: new THREE.MeshStandardMaterial({ color: 0x1e2a44, roughness: 0.12, metalness: 0.4, emissive: 0x0b1530, emissiveIntensity: 0.4 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x23252b, roughness: 0.9 }),
  hub: new THREE.MeshStandardMaterial({ color: 0xd9dde5, roughness: 0.35, metalness: 0.6 }),
  headlight: new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff1b8, emissiveIntensity: 0.6, roughness: 0.3 }),
  taillight: new THREE.MeshStandardMaterial({ color: 0xff3b3b, emissive: 0xff2020, emissiveIntensity: 0.5, roughness: 0.3 }),
  chevron: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 }),
  ice: new THREE.MeshStandardMaterial({ color: 0xc8f1ff, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.62, emissive: 0x6fd0ff, emissiveIntensity: 0.25, depthWrite: false }),
  hit: new THREE.MeshBasicMaterial({ visible: false }),
  white: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }),
};

function seatLayout(len) {
  const seats = { 2: 4, 3: 6, 4: 10 }[len];
  const rows = seats / 2;
  const L = busLen(len);
  const z0 = L / 2 - 0.42, z1 = -L / 2 + 0.26;
  const out = [];
  for (let i = 0; i < rows; i++) {
    const z = rows === 1 ? (z0 + z1) / 2 : z0 + (z1 - z0) * (i / (rows - 1));
    out.push(new THREE.Vector3(-0.17, 0, z), new THREE.Vector3(0.17, 0, z));
  }
  return out;
}

function busGeometries(len) {
  return cached('bus' + len, () => {
    const L = busLen(len), H = busH(len), W = BUS_W;
    const body = new RoundedBoxGeometry(W, H, L, 3, 0.13);
    body.translate(0, CLEAR + H / 2, 0);
    const skirt = new RoundedBoxGeometry(W + 0.035, 0.17, L + 0.035, 2, 0.06);
    skirt.translate(0, CLEAR + 0.07, 0);
    const roof = new RoundedBoxGeometry(W - 0.1, 0.06, L - 0.12, 2, 0.03);
    roof.translate(0, CLEAR + H + 0.005, 0);

    const glass = [];
    const wy = CLEAR + H * 0.63, wh = H * 0.34;
    const zStart = -L / 2 + 0.22, zEnd = L / 2 - 0.34;
    const panes = Math.max(2, Math.round((zEnd - zStart) / 0.42));
    const pl = (zEnd - zStart) / panes;
    for (const side of [-1, 1]) {
      for (let i = 0; i < panes; i++) {
        const g = new THREE.BoxGeometry(0.03, wh, pl - 0.07);
        g.translate(side * (W / 2 + 0.004), wy, zStart + pl * (i + 0.5));
        glass.push(g);
      }
    }
    const wind = new THREE.BoxGeometry(W - 0.27, H * 0.42, 0.03);
    wind.translate(0, CLEAR + H * 0.6, L / 2 + 0.004);
    glass.push(wind);
    const rear = new THREE.BoxGeometry(W - 0.34, H * 0.26, 0.03);
    rear.translate(0, CLEAR + H * 0.66, -L / 2 - 0.004);
    glass.push(rear);
    const glassG = mergeGeometries(glass);

    const wheels = [], hubs = [];
    const axles = len === 4 ? [L / 2 - 0.36, -L / 2 + 0.36, -L / 2 + 0.72] : [L / 2 - 0.3, -L / 2 + 0.32];
    for (const z of axles) for (const side of [-1, 1]) {
      const w = new THREE.CylinderGeometry(0.135, 0.135, 0.11, 16);
      w.rotateZ(Math.PI / 2); w.translate(side * (W / 2 - 0.03), 0.135, z); wheels.push(w);
      const h = new THREE.CylinderGeometry(0.06, 0.06, 0.12, 10);
      h.rotateZ(Math.PI / 2); h.translate(side * (W / 2 - 0.025), 0.135, z); hubs.push(h);
    }

    const heads = [], tails = [];
    for (const side of [-1, 1]) {
      const hl = new RoundedBoxGeometry(0.15, 0.08, 0.04, 1, 0.015);
      hl.translate(side * 0.25, CLEAR + 0.16, L / 2 + 0.01); heads.push(hl);
      const tl = new RoundedBoxGeometry(0.12, 0.08, 0.04, 1, 0.015);
      tl.translate(side * 0.27, CLEAR + 0.18, -L / 2 - 0.01); tails.push(tl);
    }

    const ry = roofY(len) + 0.004; // just above the roof slab (avoids z-fighting)
    const sockets = seatLayout(len).map((p) => {
      const g = new THREE.CircleGeometry(0.105, 18);
      g.rotateX(-Math.PI / 2); g.translate(p.x, ry, p.z); return g;
    });

    const chev = new THREE.Shape();
    chev.moveTo(0, 0.12); chev.lineTo(0.16, -0.02); chev.lineTo(0.1, -0.07); chev.lineTo(0, 0.03);
    chev.lineTo(-0.1, -0.07); chev.lineTo(-0.16, -0.02); chev.closePath();
    const chevG = new THREE.ShapeGeometry(chev);
    chevG.rotateX(-Math.PI / 2);
    chevG.rotateY(Math.PI); // tip points forward (+z), face stays up
    chevG.translate(0, ry + 0.004, L / 2 - 0.17);

    return {
      body, skirt, roof,
      glass: glassG,
      wheels: mergeGeometries(wheels), hubs: mergeGeometries(hubs),
      heads: mergeGeometries(heads), tails: mergeGeometries(tails),
      sockets: mergeGeometries(sockets),
      chevron: chevG,
      hit: new THREE.BoxGeometry(1.0, 1.1, len - 0.05).translate(0, 0.55, 0),
      ice: new RoundedBoxGeometry(W + 0.16, H + 0.26, L + 0.16, 2, 0.08).translate(0, CLEAR + H / 2 + 0.05, 0),
      seats: seatLayout(len),
      L, H,
    };
  });
}

// ---------- Text sprites (labels on buses, locks) ----------
export function labelTexture(text, { bg = null, fg = '#fff', size = 128, font = 900, stroke = 'rgba(0,0,0,0.35)', circle = false, w = 1 } = {}) {
  const c = document.createElement('canvas');
  c.width = size * w; c.height = size;
  const g = c.getContext('2d');
  if (bg) {
    g.fillStyle = bg;
    if (circle) { g.beginPath(); g.arc(c.width / 2, size / 2, size * 0.46, 0, Math.PI * 2); g.fill(); }
    else { roundRect(g, 4, 4, c.width - 8, size - 8, size * 0.22); g.fill(); }
  }
  g.font = `${font} ${Math.round(size * 0.62)}px ui-rounded, "Fredoka", "Nunito", system-ui, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (stroke) { g.lineWidth = size * 0.08; g.strokeStyle = stroke; g.strokeText(text, c.width / 2, size * 0.54); }
  g.fillStyle = fg; g.fillText(text, c.width / 2, size * 0.54);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

let qTex = null;
function questionTexture() {
  if (!qTex) qTex = labelTexture('?', { fg: '#ffffff', stroke: '#3a4358', size: 128, bg: 'rgba(58,67,88,0.55)', circle: true });
  return qTex;
}

// ---------- Bus ----------
const SKIN = [0xffd7b5, 0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffe0c4];
const HAIR = [0x2b1d14, 0x4a2c17, 0x111111, 0xe8c06a, 0x8a3b12, 0x6b4f3a];

export function makeBus(len, colorHex, opts = {}) {
  const G = busGeometries(len);
  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);
  const m = busMaterials(colorHex);
  const parts = {};
  const add = (name, geo, material, shadow = true) => {
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = shadow; mesh.receiveShadow = false;
    rig.add(mesh); parts[name] = mesh; return mesh;
  };
  add('skirt', G.skirt, m.skirt);
  add('body', G.body, m.body);
  add('roof', G.roof, m.roof, false);
  add('glass', G.glass, sharedMats.glass, false);
  add('wheels', G.wheels, sharedMats.rubber);
  add('hubs', G.hubs, sharedMats.hub, false);
  add('heads', G.heads, sharedMats.headlight, false);
  add('tails', G.tails, sharedMats.taillight, false);
  add('sockets', G.sockets, m.socket, false);
  add('chevron', G.chevron, sharedMats.chevron, false);

  // passengers' heads popping out of the roof
  const seatGroup = new THREE.Group();
  rig.add(seatGroup);
  const seatMeshes = G.seats.map((p, i) => {
    const s = makeSeatHead(i);
    s.position.set(p.x, roofY(len) + 0.0, p.z);
    s.visible = false;
    seatGroup.add(s);
    return s;
  });

  const hit = new THREE.Mesh(G.hit, sharedMats.hit);
  root.add(hit);

  const bus = { root, rig, parts, seatMeshes, hit, len, G };
  return bus;
}

export function setBusColor(bus, hex) {
  const m = busMaterials(hex);
  bus.parts.body.material = m.body;
  bus.parts.roof.material = m.roof;
  bus.parts.skirt.material = m.skirt;
  bus.parts.sockets.material = m.socket;
}

export function addMystery(bus) {
  setBusColor(bus, MYSTERY);
  const g = new THREE.PlaneGeometry(0.74, 0.74);
  const mtl = new THREE.MeshBasicMaterial({ map: questionTexture(), transparent: true, depthWrite: false });
  const marks = new THREE.Group();
  const L = bus.G.L;
  const count = bus.len === 4 ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const p = new THREE.Mesh(g, mtl);
    p.rotation.x = -Math.PI / 2;
    p.position.set(0, roofY(bus.len) + 0.012, count === 1 ? -0.05 : (i === 0 ? L * 0.2 : -L * 0.22));
    marks.add(p);
  }
  bus.rig.add(marks);
  bus.parts.sockets.visible = false;
  bus.mystery = marks;
}

export function addIce(bus, count) {
  const ice = new THREE.Mesh(bus.G.ice, sharedMats.ice);
  ice.renderOrder = 2;
  bus.rig.add(ice);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(String(count), { bg: '#3fb6ff', circle: true, stroke: 'rgba(0,40,90,0.45)' }), depthTest: false }));
  sprite.scale.set(0.62, 0.62, 1);
  sprite.position.set(0, roofY(bus.len) + 0.55, 0);
  sprite.renderOrder = 10;
  bus.rig.add(sprite);
  bus.ice = { mesh: ice, sprite };
}

export function setIceCount(bus, count) {
  if (!bus.ice) return;
  bus.ice.sprite.material.map.dispose();
  bus.ice.sprite.material.map = labelTexture(String(count), { bg: '#3fb6ff', circle: true, stroke: 'rgba(0,40,90,0.45)' });
  bus.ice.sprite.material.needsUpdate = true;
}

// ---------- People ----------
const personGeo = {
  body: new THREE.CapsuleGeometry(0.1, 0.14, 4, 10).translate(0, 0.2, 0),
  head: new THREE.SphereGeometry(0.095, 14, 12).translate(0, 0.45, 0),
  hair: new THREE.SphereGeometry(0.102, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.52).translate(0, 0.465, -0.008),
  seatHead: new THREE.SphereGeometry(0.085, 12, 10),
  seatHair: new THREE.SphereGeometry(0.091, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5).translate(0, 0.012, -0.006),
  backpack: new RoundedBoxGeometry(0.14, 0.15, 0.07, 1, 0.03).translate(0, 0.24, -0.1),
};

const skinMats = SKIN.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }));
const hairMats = HAIR.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }));

export function personMat(hex) {
  return mat('person' + hex, () => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.55 }));
}
const packMat = (hex) => mat('pack' + hex, () => new THREE.MeshStandardMaterial({ color: shade(hex, -0.35), roughness: 0.7 }));

let personCounter = 0;
export function makePerson(hex) {
  const i = personCounter++;
  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);
  const body = new THREE.Mesh(personGeo.body, personMat(hex));
  const head = new THREE.Mesh(personGeo.head, skinMats[(i * 7) % skinMats.length]);
  const hair = new THREE.Mesh(personGeo.hair, hairMats[(i * 5 + 3) % hairMats.length]);
  const pack = new THREE.Mesh(personGeo.backpack, packMat(hex));
  body.castShadow = true; head.castShadow = true;
  rig.add(body, head, hair, pack);
  return { root, rig, body, pack, hex };
}

export function setPersonColor(p, hex) {
  p.body.material = personMat(hex);
  p.pack.material = packMat(hex);
  p.hex = hex;
}

function makeSeatHead(i) {
  const g = new THREE.Group();
  const head = new THREE.Mesh(personGeo.seatHead, skinMats[(i * 3 + 1) % skinMats.length]);
  const hair = new THREE.Mesh(personGeo.seatHair, hairMats[(i * 5) % hairMats.length]);
  g.add(head, hair);
  return g;
}

// ---------- Helicopter ----------
export function makeHeli() {
  const root = new THREE.Group();
  const yellow = new THREE.MeshStandardMaterial({ color: 0xffcc22, roughness: 0.4 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 16), yellow);
  body.scale.set(1, 0.8, 1.35); body.castShadow = true;
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), sharedMats.glass);
  glass.rotation.x = Math.PI / 2.6; glass.position.set(0, 0.1, 0.42);
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.13, 1.4, 10), yellow);
  tail.rotation.x = Math.PI / 2; tail.position.set(0, 0.12, -1.1);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.25), yellow);
  fin.position.set(0, 0.3, -1.75);
  const skids = new THREE.Group();
  for (const s of [-1, 1]) {
    const sk = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.2, 6), dark);
    sk.rotation.x = Math.PI / 2; sk.position.set(s * 0.38, -0.52, 0);
    skids.add(sk);
  }
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.25, 8), dark);
  mast.position.y = 0.52;
  const rotor = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 1.9), dark);
    blade.rotation.y = (i * Math.PI) / 2; blade.position.y = 0.65;
    rotor.add(blade);
  }
  const tailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.5, 0.06), dark);
  tailRotor.position.set(0.08, 0.3, -1.75);
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1, 6), dark);
  cable.position.y = -1; cable.visible = false;
  root.add(body, glass, tail, fin, skids, mast, rotor, tailRotor, cable);
  return { root, rotor, tailRotor, cable };
}

// ---------- Environment props ----------
export function makePlanter(theme) {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.28, 0.86, 2, 0.06), new THREE.MeshStandardMaterial({ color: theme.snow ? 0xd6dde8 : 0xb9a58f, roughness: 0.85 }));
  box.position.y = 0.14; box.castShadow = true; box.receiveShadow = true;
  g.add(box);
  const soil = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.02, 0.72), new THREE.MeshStandardMaterial({ color: 0x5b4030 }));
  soil.position.y = 0.285; g.add(soil);
  if (theme.snow) {
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
    const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 12), snowMat); b1.position.y = 0.5;
    const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), snowMat); b2.position.y = 0.84;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.16, 8), new THREE.MeshStandardMaterial({ color: 0xff7a1a }));
    nose.rotation.x = Math.PI / 2; nose.position.set(0, 0.85, 0.22);
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.16, 12), new THREE.MeshStandardMaterial({ color: 0x222222 }));
    hat.position.y = 1.04;
    [b1, b2, hat].forEach((m) => (m.castShadow = true));
    g.add(b1, b2, nose, hat);
  } else {
    const fol = new THREE.MeshStandardMaterial({ color: new THREE.Color(theme.foliage[0]), roughness: 0.8, flatShading: true });
    const fol2 = new THREE.MeshStandardMaterial({ color: new THREE.Color(theme.foliage[1]), roughness: 0.8, flatShading: true });
    const b1 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 1), fol); b1.position.set(-0.08, 0.5, 0.04);
    const b2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 1), fol2); b2.position.set(0.15, 0.48, -0.1);
    const b3 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), fol2); b3.position.set(0.02, 0.72, 0);
    [b1, b2, b3].forEach((m) => (m.castShadow = true));
    // small flowers
    const fl = new THREE.MeshStandardMaterial({ color: 0xfff27a, emissive: 0x332a00 });
    for (let i = 0; i < 5; i++) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), fl);
      const a = i * 1.3;
      f.position.set(Math.cos(a) * 0.27, 0.52 + (i % 2) * 0.12, Math.sin(a) * 0.27);
      g.add(f);
    }
    g.add(b1, b2, b3);
  }
  return g;
}

export function treeGeometries(kind) {
  return cached('tree-' + kind, () => {
    if (kind === 'palm') {
      const trunkParts = [];
      for (let i = 0; i < 6; i++) {
        const seg = new THREE.CylinderGeometry(0.07 - i * 0.004, 0.085 - i * 0.004, 0.3, 7);
        seg.translate(i * 0.03, 0.15 + i * 0.28, 0);
        trunkParts.push(seg);
      }
      const leaves = [];
      for (let i = 0; i < 8; i++) {
        const leaf = new THREE.PlaneGeometry(0.95, 0.26, 6, 1);
        const pos = leaf.attributes.position;
        for (let k = 0; k < pos.count; k++) {
          const x = pos.getX(k) + 0.475; // 0..0.95 along the frond
          const w = Math.sin((x / 0.95) * Math.PI) * 0.9 + 0.1; // taper both ends
          pos.setY(k, pos.getY(k) * w);
          pos.setZ(k, -0.32 * x * x);
          pos.setX(k, x);
        }
        leaf.rotateX(-Math.PI / 2);
        leaf.computeVertexNormals();
        leaf.rotateY((i / 8) * Math.PI * 2 + (i % 2) * 0.2);
        leaf.translate(0.17, 1.8, 0);
        leaves.push(leaf);
      }
      const coco = new THREE.IcosahedronGeometry(0.1, 0).translate(0.2, 1.62, 0.05);
      return { trunk: mergeGeometries(trunkParts), crown: mergeGeometries(leaves), extra: coco };
    }
    if (kind === 'pine') {
      const trunk = new THREE.CylinderGeometry(0.07, 0.09, 0.4, 7).translate(0, 0.2, 0);
      const cones = [];
      [[0.62, 0.7, 0.55], [0.5, 0.6, 0.95], [0.36, 0.5, 1.3]].forEach(([r, h, y]) => cones.push(new THREE.ConeGeometry(r, h, 8).translate(0, y, 0)));
      const snow = [];
      [[0.3, 0.22, 1.47], [0.42, 0.18, 1.07], [0.52, 0.16, 0.68]].forEach(([r, h, y]) => snow.push(new THREE.ConeGeometry(r, h, 8).translate(0, y + 0.02, 0)));
      return { trunk, crown: mergeGeometries(cones), extra: mergeGeometries(snow) };
    }
    const trunk = new THREE.CylinderGeometry(0.06, 0.09, 0.55, 7).translate(0, 0.27, 0);
    const blobs = [
      new THREE.IcosahedronGeometry(0.48, 1).translate(0, 0.95, 0),
      new THREE.IcosahedronGeometry(0.34, 1).translate(0.25, 0.8, 0.12),
      new THREE.IcosahedronGeometry(0.3, 1).translate(-0.22, 1.2, -0.05),
    ];
    return { trunk, crown: mergeGeometries(blobs), extra: null };
  });
}

export function busStopSign() {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.1, 8), new THREE.MeshStandardMaterial({ color: 0x9aa3b5, metalness: 0.6, roughness: 0.3 }));
  pole.position.y = 0.55; pole.castShadow = true;
  const sign = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 24), [
    new THREE.MeshStandardMaterial({ color: 0x2a6bff }),
    new THREE.MeshStandardMaterial({ map: labelTexture('BUS', { bg: '#2a6bff', size: 128, stroke: null, w: 1 }) }),
    new THREE.MeshStandardMaterial({ color: 0x2a6bff }),
  ]);
  sign.rotation.x = Math.PI / 2; sign.position.y = 1.12; sign.castShadow = true;
  g.add(pole, sign);
  return g;
}
