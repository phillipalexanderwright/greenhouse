import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Arrangement, C, garland, lerp, rng, smooth, toTexture, type Materials, type Seeds } from "./flora";

export type Art = Record<string, HTMLImageElement>;
export type Fonts = { display: string; body: string };

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function shadowed<T extends THREE.Object3D>(o: T) {
  o.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) m.castShadow = m.receiveShadow = true;
  });
  return o;
}

function draw(w: number, h: number, fill: string, fn: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  fn(ctx);
  return toTexture(c);
}

function fit(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, size: number) {
  const k = size / Math.max(img.naturalWidth, img.naturalHeight);
  const w = img.naturalWidth * k;
  const h = img.naturalHeight * k;
  ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
}

function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, px: number) {
  ctx.letterSpacing = `${px}px`;
  ctx.fillText(text, x + px / 2, y);
  ctx.letterSpacing = "0px";
}

// ——— arches ———

export function archPath(w: number, h: number, target: THREE.Path) {
  const r = w / 2;
  target.moveTo(-r, 0);
  target.lineTo(-r, h - r);
  target.absarc(0, h - r, r, Math.PI, 0, true);
  target.lineTo(r, 0);
  target.closePath();
  return target;
}

class ArchCurve extends THREE.Curve<THREE.Vector3> {
  constructor(private w: number, private h: number, private z: number) {
    super();
  }
  getPoint(t: number, out = new THREE.Vector3()) {
    const r = this.w / 2;
    const leg = this.h - r;
    const arc = Math.PI * r;
    const d = t * (leg * 2 + arc);
    if (d < leg) return out.set(-r, d, this.z);
    if (d < leg + arc) {
      const a = Math.PI - (d - leg) / r;
      return out.set(Math.cos(a) * r, leg + Math.sin(a) * r, this.z);
    }
    return out.set(r, leg - (d - leg - arc), this.z);
  }
}

export function archFrame(mats: Materials, w: number, h: number, band: number, depth: number, color = C.paper) {
  const shape = archPath(w + band * 2, h + band, new THREE.Shape()) as THREE.Shape;
  shape.holes.push(archPath(w, h, new THREE.Path()));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 3, curveSegments: 48,
  });
  g.translate(0, 0, -depth);
  return new THREE.Mesh(g, mats.paper(color));
}

export function archGarland(seeds: Seeds, parent: THREE.Object3D, w: number, h: number, o: { n: number; scale: number; seed: number; spread: number; blooms?: number; z?: number }) {
  const a = new Arrangement();
  const r = w / 2;
  garland(a, new ArchCurve(w, h, o.z ?? 0.1), {
    ...o,
    outward: (p) => (p.y > h - r ? V(p.x, p.y - (h - r), 0).normalize() : V(Math.sign(p.x), 0.25, 0)),
    front: V(0, 0.1, 1),
  });
  return a.build(parent, seeds);
}

export function chairGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(new THREE.CylinderGeometry(0.42, 0.4, 0.07, 28).translate(0, 0.92, 0));
  for (const [x, z] of [[-0.29, 0.29], [0.29, 0.29], [-0.29, -0.29], [0.29, -0.29]]) {
    const g = new THREE.CylinderGeometry(0.032, 0.024, 0.95, 10);
    g.rotateX(z * 0.22);
    g.rotateZ(-x * 0.22);
    g.translate(x * 1.1, 0.46, z * 1.1);
    parts.push(g);
  }
  parts.push(new THREE.TorusGeometry(0.33, 0.021, 8, 40).rotateX(Math.PI / 2).translate(0, 0.42, 0));
  const back = (w: number, h: number, t: number) =>
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([V(-w, 0.94, -0.33), V(-w * 1.05, 0.94 + h * 0.62, -0.42), V(-w * 0.6, 0.94 + h * 0.95, -0.46), V(0, 0.94 + h, -0.47), V(w * 0.6, 0.94 + h * 0.95, -0.46), V(w * 1.05, 0.94 + h * 0.62, -0.42), V(w, 0.94, -0.33)]),
      44, t, 8,
    );
  parts.push(back(0.34, 1.08, 0.034), back(0.18, 0.86, 0.022));
  return mergeGeometries(parts.map((p) => { const g = p.toNonIndexed(); g.deleteAttribute("uv"); return g; }))!;
}

function flameMaterial() {
  return new THREE.MeshBasicMaterial({ color: "#fff0bf", toneMapped: false });
}

function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,238,180,0.95)");
  g.addColorStop(0.25, "rgba(255,220,140,0.45)");
  g.addColorStop(1, "rgba(255,210,130,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return toTexture(c);
}

export class Candle {
  group = new THREE.Group();
  private flame: THREE.Mesh;
  private glow: THREE.Sprite;
  constructor(mats: Materials, height: number, private seed: number) {
    const brass = new THREE.MeshStandardMaterial({ color: "#cfa556", metalness: 0.75, roughness: 0.35 });
    const holder = new THREE.Mesh(
      new THREE.LatheGeometry([[0, 0], [0.2, 0], [0.2, 0.025], [0.05, 0.05], [0.035, 0.24], [0.085, 0.3], [0.085, 0.35], [0, 0.35]].map(([x, y]) => new THREE.Vector2(x, y)), 28),
      brass,
    );
    const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.058, height, 18).translate(0, 0.33 + height / 2, 0), mats.paper("#fbf1dd", { emissive: "#f6d9a0", emissiveIntensity: 0.12 }));
    this.flame = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve([[0, 0], [0.036, 0.035], [0.044, 0.085], [0.024, 0.17], [0, 0.27]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(20), 18), flameMaterial());
    this.flame.position.y = 0.36 + height;
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, toneMapped: false }));
    this.glow.position.y = 0.46 + height;
    this.group.add(shadowed(holder), shadowed(wax), this.flame, this.glow);
  }
  set(lit: number, time: number) {
    const f = 1 + Math.sin(time * 9 + this.seed * 5) * 0.06 + Math.sin(time * 14.3 + this.seed) * 0.05;
    this.flame.scale.setScalar(Math.max(lit * f, 0.0001));
    this.flame.rotation.z = Math.sin(time * 3.1 + this.seed) * 0.09;
    this.glow.scale.setScalar(Math.max(lit * f * 1.25, 0.0001));
  }
}

export function vase(mats: Materials, color: string, h: number) {
  const p = [[0, 0], [0.24, 0], [0.33, 0.16], [0.34, 0.36], [0.22, 0.66], [0.13, 0.82], [0.17, 1], [0.15, 1], [0.11, 0.83]].map(([x, y]) => new THREE.Vector2(x * h, y * h));
  return new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(p).getPoints(40), 40), mats.paper(color, { side: THREE.DoubleSide, roughness: 0.6 }));
}

export type Diorama = { root: THREE.Group; inner: THREE.Group; garland: Arrangement; update: (grow: number, time: number, hover: number) => void };

const NICHE_W = 3;
const NICHE_H = 4.7;

function niche(mats: Materials, seeds: Seeds, wall: string, seed: number) {
  const root = new THREE.Group();
  const inner = new THREE.Group();
  root.add(shadowed(archFrame(mats, NICHE_W, NICHE_H, 0.26, 1.7)), inner);
  const back = new THREE.Mesh(new THREE.ShapeGeometry(archPath(NICHE_W + 0.1, NICHE_H + 0.05, new THREE.Shape()) as THREE.Shape, 48), mats.paper(wall));
  back.position.z = -1.68;
  back.receiveShadow = true;
  const floor = new THREE.Mesh(new THREE.BoxGeometry(NICHE_W + 0.5, 0.14, 2.3), mats.paper(C.paper));
  floor.position.set(0, 0.03, -0.75);
  root.add(back, shadowed(floor));
  const g = archGarland(seeds, root, NICHE_W + 0.3, NICHE_H + 0.14, { n: 58, scale: 0.4, seed, spread: 0.14, blooms: 0.36, z: 0.12 });
  return { root, inner, garland: g };
}

// Cut-paper hills, stacked like the layers of a pop-up card.
function hill(mats: Materials, color: string, z: number, y: number, amp: number, phase: number) {
  const s = new THREE.Shape();
  const w = NICHE_W / 2 - 0.02;
  s.moveTo(-w, 0.05);
  for (let i = 0; i <= 24; i++) {
    const x = lerp(-w, w, i / 24);
    s.lineTo(x, y + Math.sin(x * 1.7 + phase) * amp + Math.sin(x * 3.9 + phase * 2) * amp * 0.25);
  }
  s.lineTo(w, 0.05);
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }), mats.paper(color));
  m.position.z = z;
  return shadowed(m);
}

export function dioramas(mats: Materials, seeds: Seeds): Diorama[] {
  // Plants: a pot, a stem, everything on its way up
  const plants = niche(mats, seeds, "#dfe0c6", 3);
  const layersA = [hill(mats, "#c5cba9", -1.45, 1.75, 0.26, 0.4), hill(mats, C.sage, -1.15, 1.15, 0.2, 2), hill(mats, C.moss, -0.85, 0.62, 0.14, 4.4)];
  plants.inner.add(...layersA);
  const pot = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.34, 0], [0.45, 0.6], [0.52, 0.6], [0.52, 0.74], [0.45, 0.74], [0.42, 0.62], [0, 0.6]].map(([x, y]) => new THREE.Vector2(x, y)), 40), mats.paper("#d3988c"));
  pot.position.set(0, 0.1, -0.35);
  plants.inner.add(shadowed(pot));
  const bush = new Arrangement();
  const r = rng(17);
  for (let i = 0; i < 22; i++) {
    const a = r() * 6.28;
    const lean = 0.25 + r() * 0.8;
    bush.add(i % 3 ? "leaf" : "sage", V(Math.cos(a) * 0.12, 0.62, Math.sin(a) * 0.12), V(Math.cos(a) * lean, 1.1, Math.sin(a) * lean), 0.5 + r() * 0.42, r() * 6.28, 0.25 + r() * 0.4);
  }
  const stems: THREE.Mesh[] = [];
  ([[0, 2.95, 0, "lily", 0.46], [-0.62, 2.3, 0.12, "half", 0.4], [0.66, 2.42, 0.1, "pale", 0.4], [0.3, 1.9, 0.42, "bud", 0.34]] as const).forEach(([x, y, z, kind, s], i) => {
    const curve = new THREE.QuadraticBezierCurve3(V(0, 0.6, 0), V(x * 0.25, y * 0.7, z * 0.4), V(x, y, z));
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.024, 8), mats.stem);
    m.position.copy(pot.position);
    stems.push(m);
    plants.inner.add(shadowed(m));
    bush.add(kind, V(x, y, z), curve.getTangent(1).add(V(0, -0.2, 0.75)), s, i, 0.7 + i * 0.07);
  });
  const bushRoot = new THREE.Group();
  bushRoot.position.copy(pot.position);
  plants.inner.add(bushRoot);
  bush.build(bushRoot, seeds);

  // Spaces: a table by a window, a lamp, a candle already lit
  const spaces = niche(mats, seeds, "#ecccc4", 8);
  const sun = new THREE.Mesh(new THREE.CircleGeometry(0.62, 48), new THREE.MeshBasicMaterial({ color: "#f6dfa3", toneMapped: false }));
  sun.position.set(0.28, 3.15, -1.6);
  const win = archFrame(mats, 1.5, 2.1, 0.09, 0.09, C.paper);
  win.position.set(0, 1.75, -1.5);
  const bars = new THREE.Group();
  bars.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.1, 0.05), win.material), new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 0.05).translate(0, -0.1, 0), win.material));
  bars.position.set(0, 2.8, -1.53);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.74, 0.07, 48), mats.paper("#b9946f"));
  top.position.set(0, 1.15, -0.7);
  const leg = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.42, 0], [0.4, 0.05], [0.08, 0.14], [0.06, 1], [0.16, 1.1]].map(([x, y]) => new THREE.Vector2(x, y)), 28), mats.paper("#a98460"));
  leg.position.set(0, 0.08, -0.7);
  const lamp = new THREE.Group();
  const shade = new THREE.Mesh(new THREE.LatheGeometry([[0.05, 0.36], [0.2, 0.32], [0.48, 0.05], [0.5, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 40), mats.paper(C.mauve, { side: THREE.DoubleSide }));
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.3, 6).translate(0, 1, 0), mats.paper(C.ink));
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 18).translate(0, 0.04, 0), flameMaterial());
  lamp.add(shadowed(shade), cord, bulb);
  lamp.position.set(-0.55, 3.35, -0.65);
  const candle = new Candle(mats, 0.42, 2);
  candle.group.position.set(-0.32, 1.18, -0.55);
  const v = vase(mats, "#e9dcc3", 0.52);
  v.position.set(0.28, 1.18, -0.68);
  const posy = new Arrangement();
  for (let i = 0; i < 9; i++) posy.add((["lily", "straw", "euc", "gold", "pale", "sage", "bud", "leaf", "straw"] as const)[i], V((r() - 0.5) * 0.1, 0.5, (r() - 0.5) * 0.1), V(Math.cos(i * 2.4) * 0.6, 1, Math.sin(i * 2.4) * 0.5 + 0.25), i < 6 && i !== 2 ? 0.2 : 0.26, i, 0.4 + i * 0.05);
  posy.build(v, seeds);
  const stool = new THREE.Mesh(chairGeometry(), mats.paper("#c4a27e"));
  stool.scale.setScalar(0.92);
  stool.position.set(0.86, 0.09, -0.85);
  stool.rotation.y = -1.9;
  spaces.inner.add(sun, shadowed(win), shadowed(bars), shadowed(top), shadowed(leg), lamp, candle.group, shadowed(v), shadowed(stool));

  // People: ten little chairs drawn up to one round table
  const people = niche(mats, seeds, "#f0dcb0", 14);
  const layersC = [hill(mats, "#e8c4a6", -1.45, 1.9, 0.22, 1.2), hill(mats, C.pink, -1.2, 1.35, 0.16, 3.1)];
  people.inner.add(...layersC);
  const ring = new THREE.Group();
  ring.position.set(0, 0.1, -0.62);
  const cloth = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.74, 0.52, 60, 1), mats.paper("#fbf4e6"));
  cloth.position.y = 0.27;
  ring.add(shadowed(cloth));
  const chairs: THREE.Mesh[] = [];
  const cg = chairGeometry();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.31;
    const ch = new THREE.Mesh(cg, mats.paper(i % 2 ? C.pink : C.moss));
    ch.scale.setScalar(0.44);
    ch.position.set(Math.sin(a) * 1.02, 0, Math.cos(a) * 0.78);
    ch.rotation.y = a + Math.PI;
    chairs.push(ch);
    ring.add(shadowed(ch));
  }
  const centre = new Arrangement();
  for (let i = 0; i < 12; i++) centre.add((["lily", "leaf", "gold", "sage", "straw", "leaf"] as const)[i % 6], V(0, 0.52, 0), V(Math.cos(i * 2.4) * 0.8, 0.8, Math.sin(i * 2.4) * 0.8), 0.2, i, 0.5 + i * 0.03);
  centre.build(ring, seeds);
  people.inner.add(ring);
  const strand = new THREE.Group();
  const bulbs: THREE.Mesh[] = [];
  const swag = new THREE.QuadraticBezierCurve3(V(-1.45, 3.7, -0.7), V(0, 2.75, -0.5), V(1.45, 3.7, -0.7));
  strand.add(new THREE.Mesh(new THREE.TubeGeometry(swag, 40, 0.01, 6), mats.paper(C.olive)));
  for (let i = 1; i < 10; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 14), flameMaterial());
    b.position.copy(swag.getPoint(i / 10)).add(V(0, -0.09, 0));
    bulbs.push(b);
    strand.add(b);
  }
  people.inner.add(strand);

  const depth = (layers: THREE.Object3D[], h: number) => layers.forEach((l, i) => { l.position.x = Math.sin(h * 1.4) * 0.05 * (i + 1); });
  return [
    { ...plants, update: (g, t, h) => {
      plants.garland.grow(g); bush.grow(g); depth(layersA, h);
      stems.forEach((s, i) => s.scale.setScalar(Math.max(smooth(0.18 + i * 0.05, 0.62, g), 0.001)));
      bushRoot.rotation.y = Math.sin(t * 0.5) * 0.06 + h * 0.35;
    } },
    { ...spaces, update: (g, t, h) => {
      spaces.garland.grow(g); posy.grow(g);
      candle.set(smooth(0.6, 0.85, g), t);
      lamp.rotation.z = Math.sin(t * 1.1) * (0.03 + h * 0.13);
      sun.scale.setScalar(lerp(0.3, 1, smooth(0.2, 0.9, g)) + h * 0.12);
    } },
    { ...people, update: (g, t, h) => {
      people.garland.grow(g); centre.grow(g); depth(layersC, h);
      ring.rotation.y = h * 0.5 + Math.sin(t * 0.3) * 0.05;
      chairs.forEach((c, i) => c.scale.setScalar(0.44 * Math.max(smooth(0.25 + i * 0.045, 0.42 + i * 0.045, g), 0.001)));
      bulbs.forEach((b, i) => b.scale.setScalar(Math.max(smooth(0.5 + i * 0.03, 0.6 + i * 0.03, g) * (1 + Math.sin(t * 2.4 + i) * 0.08), 0.001)));
    } },
  ];
}

// ——— the box ———

export type Gift = { root: THREE.Group; rest: THREE.Vector3; restRot: THREE.Euler; size: number; live?: (time: number, on: number) => void };

const card = (w: number, h: number, front: THREE.Texture, back: THREE.Texture | null, mats: Materials, t = 0.035) => {
  const edge = mats.paper(C.paper);
  const f = mats.paper("#ffffff", { map: front });
  const b = back ? mats.paper("#ffffff", { map: back }) : edge;
  return shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h, t), [edge, edge, edge, edge, f, b]));
};

export function gifts(mats: Materials, seeds: Seeds, art: Art, fonts: Fonts): Gift[] {
  const D = fonts.display;
  const B = fonts.body;

  // embossed postcards
  const front = draw(720, 1010, C.paper, (ctx) => {
    ctx.strokeStyle = C.earth; ctx.lineWidth = 3; ctx.strokeRect(34, 34, 652, 942);
    fit(ctx, art.arch, 360, 450, 730);
    ctx.fillStyle = C.mauve; ctx.font = `500 25px ${B}`; spaced(ctx, "PLANTS · SPACES · PEOPLE", 360, 905, 7);
  });
  const front2 = draw(720, 1010, "#f3e2d8", (ctx) => {
    ctx.strokeStyle = C.mauve; ctx.lineWidth = 3; ctx.strokeRect(34, 34, 652, 942);
    fit(ctx, art["seal-moth"], 360, 430, 470);
    ctx.fillStyle = C.olive; ctx.font = `italic 400 56px ${D}`; ctx.fillText("a more natural tomorrow", 360, 815);
  });
  const front3 = draw(720, 1010, "#dfe0c9", (ctx) => {
    ctx.strokeStyle = C.olive; ctx.lineWidth = 3; ctx.strokeRect(34, 34, 652, 942);
    fit(ctx, art.logo, 360, 480, 560);
  });
  const mailBack = draw(720, 1010, C.paper, (ctx) => {
    ctx.strokeStyle = C.earth; ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(90, 560 + i * 62); ctx.lineTo(630, 560 + i * 62); ctx.stroke(); }
    ctx.strokeRect(490, 80, 140, 170); fit(ctx, art.star, 560, 165, 100);
  });
  const postcards = new THREE.Group();
  [[front3, -0.62, -0.09, 0.28], [front2, 0.6, -0.06, -0.24], [front, 0, 0.05, 0.02]].forEach(([tex, x, z, rot]) => {
    const m = card(1.62, 2.27, tex as THREE.Texture, mailBack, mats);
    m.position.set(x as number, 0, z as number);
    m.rotation.z = rot as number;
    postcards.add(m);
  });

  // dried flowers
  const bouquet = new THREE.Group();
  const arr = new Arrangement();
  const r = rng(41);
  const stemGeo: THREE.BufferGeometry[] = [];
  const kinds = ["lily", "straw", "gold", "euc", "pale", "straw", "sage", "bud", "gold", "euc", "half", "straw", "leaf", "gold", "euc", "lily", "straw", "sage", "pale", "leaf"] as const;
  kinds.forEach((k, i) => {
    const a = i * 2.4;
    const rad = 0.2 + Math.sqrt(i / kinds.length) * 0.78;
    const tip = V(Math.cos(a) * rad, 0.75 + (1 - rad) * 0.75 + r() * 0.2, Math.sin(a) * rad * 0.75);
    const foot = V(-Math.cos(a) * 0.2, -1.55 - r() * 0.2, -Math.sin(a) * 0.2);
    const curve = new THREE.QuadraticBezierCurve3(foot, V(0, -0.45, 0), tip);
    stemGeo.push(new THREE.TubeGeometry(curve, 14, 0.018, 6));
    const small = k === "straw" || k === "gold";
    const green = k === "euc" || k === "leaf" || k === "sage";
    arr.add(k, green ? V(tip.x * 0.55, 0.1, tip.z * 0.55) : tip, V(tip.x * 1.1, 1, tip.z * 1.1 + 0.4), small ? 0.6 : green ? 0.62 : 0.32, r() * 6);
  });
  bouquet.add(shadowed(new THREE.Mesh(mergeGeometries(stemGeo)!, mats.paper("#8f9a72"))));
  arr.build(bouquet, seeds);
  const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.16, 1.15, 40, 6, true), mats.paper("#f0dfd0", { side: THREE.DoubleSide }));
  const wp = wrap.geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < wp.count; i++) {
    const a = Math.atan2(wp.getZ(i), wp.getX(i));
    const k = 1 + Math.sin(a * 7) * 0.07 * (wp.getY(i) + 0.6);
    wp.setXYZ(i, wp.getX(i) * k, wp.getY(i) + Math.sin(a * 3) * 0.05, wp.getZ(i) * k);
  }
  wrap.geometry.computeVertexNormals();
  wrap.position.y = -0.42;
  const tie = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.035, 10, 40).rotateX(Math.PI / 2), mats.paper(C.mauve));
  tie.position.y = -0.86;
  bouquet.add(shadowed(wrap), shadowed(tie));

  // a poem
  const poemTex = draw(760, 1060, C.paper, (ctx) => {
    fit(ctx, art.acanthus, 380, 190, 190);
    ctx.fillStyle = C.ink; ctx.font = `600 78px ${D}`; ctx.fillText("A poem", 380, 370);
    ctx.fillStyle = C.mauve; ctx.beginPath(); ctx.arc(380, 445, 6, 0, 7); ctx.fill();
    ctx.fillStyle = "#5f6458"; ctx.font = `italic 400 52px ${D}`;
    ["something short", "enough to memorize,", "good enough", "to want to"].forEach((l, i) => ctx.fillText(l, 380, 540 + i * 78));
    fit(ctx, art.flourish, 380, 935, 150);
  });
  const poem = new THREE.Group();
  const sheet = new THREE.PlaneGeometry(1.85, 2.58, 24, 34);
  const sp = sheet.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sp.count; i++) {
    const y = sp.getY(i) / 1.29;
    const x = sp.getX(i) / 0.92;
    sp.setZ(i, 0.12 * y * y + 0.05 * Math.sin(x * 2.4 + y) + Math.max(0, x + y - 1.35) * 0.55);
  }
  sheet.computeVertexNormals();
  poem.add(shadowed(new THREE.Mesh(sheet, mats.paper("#ffffff", { map: poemTex, side: THREE.DoubleSide }))));

  // song of the month
  const song = new THREE.Group();
  const sleeveTex = draw(900, 900, C.mauve, (ctx) => {
    ctx.fillStyle = "#c98a8f"; ctx.beginPath(); ctx.arc(450, 1010, 640, 0, 7); ctx.fill();
    ctx.fillStyle = "#e7c36b"; ctx.beginPath(); ctx.arc(640, 250, 118, 0, 7); ctx.fill();
    ctx.fillStyle = "#f0d9c6"; ctx.beginPath(); ctx.arc(250, 1120, 520, 0, 7); ctx.fill();
    ctx.fillStyle = C.paper; ctx.font = `600 104px ${D}`; ctx.textAlign = "left";
    ctx.fillText("Song", 78, 140); ctx.font = `italic 400 72px ${D}`; ctx.fillText("of the month", 82, 226);
    fit(ctx, art.logo, 270, 730, 270);
  });
  const labelTex = draw(512, 512, "#e7c36b", (ctx) => {
    ctx.fillStyle = C.ink; ctx.font = `600 58px ${D}`; ctx.fillText("Second Nature", 256, 150);
    ctx.font = `500 24px ${B}`; spaced(ctx, "SAN DIEGO", 256, 380, 6);
  });
  const grooves = draw(1024, 1024, "#3c4337", (ctx) => {
    for (let i = 0; i < 150; i++) {
      ctx.strokeStyle = i % 27 === 0 ? "#2e342a" : i % 2 ? "#4b5445" : "#363d32";
      ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(512, 512, 178 + i * 2.15, 0, 7); ctx.stroke();
    }
  });
  const disc = new THREE.Group();
  const vinyl = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, 0.03, 80), [
    new THREE.MeshStandardMaterial({ color: "#333a30", roughness: 0.4 }),
    new THREE.MeshPhysicalMaterial({ map: grooves, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.25 }),
    new THREE.MeshPhysicalMaterial({ map: grooves, roughness: 0.32 }),
  ]);
  const label = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.036, 48), [mats.paper(C.yellow), mats.paper("#ffffff", { map: labelTex }), mats.paper(C.yellow)]);
  disc.add(shadowed(vinyl), shadowed(label));
  disc.rotation.x = Math.PI / 2;
  const spin = new THREE.Group();
  spin.add(disc);
  spin.position.set(0.72, 0, -0.05);
  const sleeve = card(2.15, 2.15, sleeveTex, null, mats, 0.05);
  sleeve.position.set(-0.32, 0, 0.03);
  song.add(spin, sleeve);

  // flash tattoos
  const flashTex = draw(820, 1060, "#f5e8d6", (ctx) => {
    ctx.strokeStyle = C.mauve; ctx.lineWidth = 4; ctx.strokeRect(36, 36, 748, 988);
    ctx.lineWidth = 1.5; ctx.strokeRect(50, 50, 720, 960);
    ctx.fillStyle = C.mauve; ctx.font = `600 66px ${D}`; ctx.fillText("Flash", 410, 118);
    ([["seal-moth", 220, 310, 250], ["star", 600, 280, 190], ["cameo-tulip", 600, 540, 250], ["acanthus", 215, 610, 220], ["seal-blooms", 220, 865, 230], ["flourish", 590, 830, 230]] as const).forEach(([n, x, y, s]) => fit(ctx, art[n], x, y, s));
  });
  const flash = new THREE.Group();
  const fs = new THREE.PlaneGeometry(1.95, 2.52, 24, 30);
  const fp = fs.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < fp.count; i++) {
    const y = fp.getY(i) / 1.26;
    const x = fp.getX(i) / 0.97;
    fp.setZ(i, 0.1 * x * x + Math.max(0, -x - y - 1.3) * 0.6 + 0.04 * Math.sin(y * 3));
  }
  fs.computeVertexNormals();
  flash.add(shadowed(new THREE.Mesh(fs, mats.paper("#ffffff", { map: flashTex, side: THREE.DoubleSide }))));

  // prompts to create
  const prompts = new THREE.Group();
  const words = [["draw", "#e4e3cd", "sprig"], ["write", "#f2ddd5", "acanthus"], ["plant", "#f3e4bd", "cameo-sprig"], ["make", C.paper, "star"]] as const;
  words.forEach(([w, bg, orn], i) => {
    const tex = draw(560, 780, bg, (ctx) => {
      ctx.strokeStyle = C.olive; ctx.lineWidth = 2.5; ctx.strokeRect(28, 28, 504, 724);
      fit(ctx, art[orn], 280, 270, 220);
      ctx.fillStyle = C.ink; ctx.font = `italic 500 128px ${D}`; ctx.fillText(w, 280, 545);
    });
    const m = card(1.2, 1.67, tex, null, mats, 0.03);
    const f = i - 1.5;
    m.position.set(f * 0.62, -Math.abs(f) * 0.13, i * 0.05);
    m.rotation.z = -f * 0.17;
    prompts.add(m);
  });
  const pencil = new THREE.Group();
  pencil.add(
    new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2, 6), mats.paper(C.olive)),
    new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 6).translate(0, 1.1, 0), mats.paper("#e2c79c")),
    new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.07, 6).translate(0, 1.18, 0), mats.paper(C.ink)),
    new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.16, 12).translate(0, -1.02, 0), mats.paper(C.pink)),
  );
  pencil.position.set(0.2, -0.8, 0.42);
  pencil.rotation.z = 1.25;
  prompts.add(shadowed(pencil));

  const flat = new THREE.Euler(-Math.PI / 2, 0, 0.2);
  return [
    { root: postcards, rest: V(-0.95, 0.62, 0.2), restRot: new THREE.Euler(-Math.PI / 2, 0, 0.12), size: 0.62 },
    { root: bouquet, rest: V(0.85, 0.85, 0.1), restRot: new THREE.Euler(-1.25, 0.2, -1.1), size: 0.66 },
    { root: poem, rest: V(-0.5, 0.7, -0.2), restRot: flat, size: 0.6 },
    { root: song, rest: V(0.4, 0.5, -0.1), restRot: flat, size: 0.6, live: (t, on) => { disc.rotation.y = t * 1.6; spin.position.x = lerp(0.1, 0.72, on); } },
    { root: flash, rest: V(0.3, 0.6, 0.1), restRot: flat, size: 0.6 },
    { root: prompts, rest: V(-0.3, 0.8, 0.45), restRot: flat, size: 0.6 },
  ];
}

export function mailer(mats: Materials, seeds: Seeds, art: Art, fonts: Fonts) {
  const W = 4.4, H = 1.5, DP = 3.4, T = 0.09;
  const root = new THREE.Group();
  const kraft = mats.paper("#f4e8d4");
  const wall = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material | THREE.Material[] = kraft) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    root.add(shadowed(b));
    return b;
  };
  const faceTex = draw(1408, 480, "#f4e8d4", (ctx) => {
    ctx.fillStyle = C.olive; ctx.font = `600 84px ${fonts.display}`; spaced(ctx, "SECOND NATURE", 704, 225, 17);
    ctx.strokeStyle = C.earth; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(470, 300); ctx.lineTo(938, 300); ctx.stroke();
    ctx.fillStyle = C.mauve; ctx.beginPath(); ctx.arc(704, 300, 9, 0, 7); ctx.fill();
    ctx.font = `500 32px ${fonts.body}`; spaced(ctx, "PLANTS · SPACES · PEOPLE", 704, 365, 11);
  });
  const face = mats.paper("#ffffff", { map: faceTex });
  wall(W, T, DP, 0, T / 2, 0);
  wall(W, H, T, 0, H / 2, DP / 2, [kraft, kraft, kraft, kraft, face, kraft]);
  wall(W, H, T, 0, H / 2, -DP / 2);
  wall(T, H, DP, -W / 2, H / 2, 0);
  wall(T, H, DP, W / 2, H / 2, 0);

  const outside = draw(1400, 1090, "#f4e8d4", (ctx) => fit(ctx, art.logo, 700, 545, 780));
  const inside = draw(1400, 1090, "#dfa9ab", (ctx) => {
    ctx.globalAlpha = 0.2;
    for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) fit(ctx, art[(i + j) % 2 ? "sprig" : "star"], 80 + i * 156, 80 + j * 156, 78);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#dfa9ab"; ctx.fillRect(190, 500, 1020, 350);
    ctx.fillStyle = C.ink; ctx.font = `italic 500 128px ${fonts.display}`;
    ctx.fillText("“go outside,", 700, 595); ctx.fillText("make something.”", 700, 745);
  });
  inside.center.set(0.5, 0.5);
  const lid = new THREE.Group();
  lid.position.set(0, H, -DP / 2);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(W + 0.14, T, DP + 0.12), [kraft, kraft, mats.paper("#ffffff", { map: outside }), mats.paper("#ffffff", { map: inside }), kraft, kraft]);
  panel.position.set(0, T / 2, DP / 2);
  const flap = new THREE.Mesh(new RoundedBoxGeometry(W + 0.1, 0.32, T * 0.8, 3, 0.03), kraft);
  flap.position.set(0, -0.12, DP + 0.09);
  lid.add(shadowed(panel), shadowed(flap));
  root.add(lid);

  // the belly band, printed in the lily's pink
  const band = new THREE.Group();
  const bm = mats.paper(C.pink);
  const bw = 0.62;
  for (const [w, h, d, x, y, z] of [[bw, 0.025, DP + 0.5, 0, H + T + 0.03, 0.03], [bw, H + T, 0.025, 0, (H + T) / 2, DP / 2 + 0.24], [bw, H + T, 0.025, 0, (H + T) / 2, -DP / 2 - 0.2]]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bm);
    b.position.set(x, y, z);
    band.add(b);
  }
  const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.36, 0.07, 40).rotateX(Math.PI / 2), mats.paper(C.mauve, { roughness: 0.45 }));
  seal.position.set(0, H * 0.62, DP / 2 + 0.29);
  band.add(shadowed(seal));
  shadowed(band);
  band.position.x = -1.85;
  root.add(band);

  // shredded tissue
  const r = rng(77);
  const strip = new THREE.PlaneGeometry(0.075, 0.95, 1, 9);
  const st = strip.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < st.count; i++) st.setZ(i, Math.sin(st.getY(i) * 9) * 0.085);
  strip.computeVertexNormals();
  const N = 420;
  const tissue = new THREE.InstancedMesh(strip, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.85 }), N);
  const o = new THREE.Object3D();
  const pal = ["#f1d3cd", "#f8efe0", "#d9d7c0", "#e7bcbc", "#c5cba9"].map((c) => new THREE.Color(c));
  for (let i = 0; i < N; i++) {
    o.position.set((r() - 0.5) * (W - 0.7), 0.55 + r() * 0.62, (r() - 0.5) * (DP - 0.7));
    o.rotation.set(r() * 6, r() * 6, r() * 6);
    o.updateMatrix();
    tissue.setMatrixAt(i, o.matrix);
    tissue.setColorAt(i, pal[i % pal.length]);
  }
  tissue.castShadow = tissue.receiveShadow = true;
  root.add(tissue);

  const nest = new Arrangement();
  for (let i = 0; i < 30; i++) {
    const edge = r() * 6.28;
    nest.add((["leaf", "euc", "lily", "sage", "straw", "gold"] as const)[i % 6], V(Math.cos(edge) * (W / 2 - 0.55), 0.95, Math.sin(edge) * (DP / 2 - 0.5)), V(Math.cos(edge) * 0.9, 1, Math.sin(edge) * 0.9), i % 6 === 2 ? 0.27 : i % 6 > 3 ? 0.42 : 0.42, r() * 6, r());
  }
  nest.build(root, seeds);

  return {
    root,
    set(open: number, unwrap: number) {
      lid.rotation.x = -open * 1.95;
      band.position.x = -1.85 - unwrap * 3.6;
      band.position.y = Math.sin(unwrap * Math.PI) * 0.35;
      band.rotation.z = unwrap * 0.35;
      band.scale.setScalar(Math.max(1 - smooth(0.6, 1, unwrap), 0.0001));
      nest.grow(open);
    },
  };
}

// ——— the long table ———

export const TABLE_L = 21;
const TABLE_W = 3;
const TABLE_H = 1.62;

function tablecloth() {
  const rings = 14;
  const seg = 420;
  const pos: number[] = [];
  const idx: number[] = [];
  const hw = TABLE_W / 2, hl = TABLE_L / 2, rad = 0.28;
  const per = 2 * (TABLE_W + TABLE_L) - 8 * rad + 2 * Math.PI * rad;
  const edge = (s: number) => {
    // walk a rounded rectangle, returning point + outward normal
    let d = s * per;
    const sides: [number, number, number, number, number, number, number][] = [
      [hw, -hl + rad, 0, 1, TABLE_L - 2 * rad, hw - rad, hl - rad],
      [hw - rad, hl, -1, 0, TABLE_W - 2 * rad, -hw + rad, hl - rad],
      [-hw, hl - rad, 0, -1, TABLE_L - 2 * rad, -hw + rad, -hl + rad],
      [-hw + rad, -hl, 1, 0, TABLE_W - 2 * rad, hw - rad, -hl + rad],
    ];
    for (let i = 0; i < 4; i++) {
      const [x, z, dx, dz, len, cx, cz] = sides[i];
      if (d <= len) return [x + dx * d, z + dz * d, dz, -dx] as const;
      d -= len;
      const arc = (Math.PI / 2) * rad;
      if (d <= arc) {
        const a = (i * Math.PI) / 2 + d / rad;
        return [cx + Math.cos(a) * rad, cz + Math.sin(a) * rad, Math.cos(a), Math.sin(a)] as const;
      }
      d -= arc;
    }
    return [hw, -hl + rad, 1, 0] as const;
  };
  for (let k = 0; k <= rings; k++) {
    const f = k / rings;
    for (let i = 0; i <= seg; i++) {
      const [x, z, nx, nz] = edge((i % seg) / seg);
      const s = (i % seg) / seg * per;
      const fold = (Math.sin(s * 3.1) * 0.6 + Math.sin(s * 5.7 + 1.3) * 0.4) * 0.12 * f;
      const out = 0.03 * Math.sin((f * Math.PI) / 2) + f * 0.12 + fold;
      pos.push(x + nx * out, TABLE_H - f * 1.02 - 0.03 * Math.sin(f * 1.2) + Math.sin(s * 3.1) * 0.02 * f, z + nz * out);
      if (k < rings && i < seg) {
        const a = k * (seg + 1) + i;
        const b = a + seg + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }
  const skirt = new THREE.BufferGeometry();
  skirt.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  skirt.setIndex(idx);
  skirt.computeVertexNormals();
  return skirt;
}

export function longTable(mats: Materials, seeds: Seeds) {
  const root = new THREE.Group();
  const linen = mats.paper("#fbf3e4", { side: THREE.DoubleSide });
  // same rounded corners as the cloth that hangs from it
  const [tw, tl, tr] = [TABLE_W / 2, TABLE_L / 2, 0.28];
  const plan = new THREE.Shape();
  plan.moveTo(tw, -tl + tr);
  plan.absarc(tw - tr, tl - tr, tr, 0, Math.PI / 2, false);
  plan.absarc(-tw + tr, tl - tr, tr, Math.PI / 2, Math.PI, false);
  plan.absarc(-tw + tr, -tl + tr, tr, Math.PI, Math.PI * 1.5, false);
  plan.absarc(tw - tr, -tl + tr, tr, Math.PI * 1.5, Math.PI * 2, false);
  const top = new THREE.Mesh(new THREE.ShapeGeometry(plan, 12).rotateX(-Math.PI / 2), linen);
  top.position.y = TABLE_H;
  root.add(shadowed(new THREE.Mesh(tablecloth(), linen)), shadowed(top));
  const runner = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.015, TABLE_L - 0.2), mats.paper("#d9b0ab"));
  runner.position.y = TABLE_H + 0.012;
  runner.receiveShadow = true;
  root.add(runner);

  const chairG = chairGeometry();
  const chairs = new THREE.InstancedMesh(chairG, mats.paper("#ffffff"), 20);
  const lathe = (pts: number[][], n = 40) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);
  const plates = new THREE.InstancedMesh(lathe([[0, 0.02], [0.26, 0.02], [0.4, 0.06], [0.41, 0.05], [0.27, 0], [0, 0]], 48), mats.paper("#f6ead6", { roughness: 0.4, side: THREE.DoubleSide }), 20);
  const small = new THREE.InstancedMesh(lathe([[0, 0.045], [0.17, 0.045], [0.27, 0.08], [0.28, 0.07], [0.18, 0.03], [0, 0.03]], 48), mats.paper("#ffffff", { roughness: 0.4, side: THREE.DoubleSide }), 20);
  const glass = new THREE.InstancedMesh(
    lathe([[0, 0], [0.13, 0], [0.13, 0.012], [0.016, 0.03], [0.014, 0.27], [0.09, 0.34], [0.135, 0.46], [0.115, 0.62], [0.108, 0.62], [0.126, 0.46], [0.08, 0.35], [0, 0.3]], 32),
    new THREE.MeshPhysicalMaterial({ color: "#fff6ee", transparent: true, opacity: 0.38, roughness: 0.06, side: THREE.DoubleSide, clearcoat: 1, depthWrite: false }),
    20,
  );
  const wine = new THREE.InstancedMesh(lathe([[0, 0.31], [0.078, 0.352], [0.12, 0.455], [0, 0.455]], 28), new THREE.MeshPhysicalMaterial({ color: "#a8485a", roughness: 0.15, transparent: true, opacity: 0.86 }), 20);
  const cutlery = new THREE.InstancedMesh(new RoundedBoxGeometry(0.03, 0.012, 0.52, 2, 0.005), new THREE.MeshStandardMaterial({ color: "#cda55a", metalness: 0.8, roughness: 0.3 }), 40);
  const sets = [chairs, plates, small, glass, wine, cutlery];
  sets.forEach((m) => { m.castShadow = m !== glass; m.receiveShadow = true; m.frustumCulled = false; root.add(m); });
  const seats = Array.from({ length: 20 }, (_, i) => {
    const side = i < 10 ? 1 : -1;
    const n = i % 10;
    return { side, z: -TABLE_L / 2 + 1.35 + n * ((TABLE_L - 2.7) / 9), at: (side === 1 ? 0 : 0.45) + n * 0.045 };
  });
  const cPink = new THREE.Color("#d9a0a2"), cGreen = new THREE.Color("#93a27d"), cPlate = [new THREE.Color("#e6b9b6"), new THREE.Color("#cdd3b4")];
  seats.forEach((s, i) => {
    chairs.setColorAt(i, s.side === 1 ? cGreen : cPink);
    small.setColorAt(i, cPlate[s.side === 1 ? 1 : 0]);
  });

  // flowers down the table
  const flowers = new Arrangement();
  const r = rng(63);
  for (let i = 0; i < 150; i++) {
    const z = lerp(-TABLE_L / 2 + 0.6, TABLE_L / 2 - 0.6, (i + r()) / 150);
    const k = r();
    const kind = k < 0.28 ? "leaf" : k < 0.46 ? "euc" : k < 0.58 ? "sage" : k < 0.7 ? "lily" : k < 0.78 ? "pale" : k < 0.84 ? "half" : k < 0.93 ? "straw" : "gold";
    const green = kind === "leaf" || kind === "euc" || kind === "sage";
    const a = r() * 6.28;
    flowers.add(kind, V((r() - 0.5) * 0.4, TABLE_H + 0.06 + (green ? 0 : 0.14 + r() * 0.16), z), green ? V(Math.cos(a) * 0.9, 0.35 + r() * 0.5, Math.sin(a) * 1.5) : V(Math.cos(a) * 0.55, 1, Math.sin(a) * 0.55), green ? 0.32 + r() * 0.14 : kind === "straw" || kind === "gold" ? 0.42 : 0.21 + r() * 0.08, r() * 6.28, Math.abs(z / (TABLE_L / 2)) * 0.8);
  }
  flowers.build(root, seeds);

  const candles = Array.from({ length: 11 }, (_, i) => {
    const c = new Candle(mats, 0.5 + (i % 3) * 0.17, i);
    c.group.position.set(i % 2 ? 0.34 : -0.34, TABLE_H + 0.01, lerp(TABLE_L / 2 - 1.1, -TABLE_L / 2 + 1.1, i / 10));
    root.add(c.group);
    return c;
  });
  const lights = [0.72, 0.36, 0, -0.36, -0.72].map((f) => {
    const l = new THREE.PointLight("#ffd3a3", 0, 8, 1.6);
    l.position.set(0, TABLE_H + 1.3, (f * TABLE_L) / 2);
    root.add(l);
    return l;
  });

  // lanterns strung overhead
  const strand = new THREE.Group();
  const bulbs: THREE.Mesh[] = [];
  const bulbG = new THREE.SphereGeometry(0.085, 14, 14);
  for (let s = 0; s < 5; s++) {
    const z0 = lerp(TABLE_L / 2 + 1, -TABLE_L / 2 - 1, s / 5);
    const z1 = lerp(TABLE_L / 2 + 1, -TABLE_L / 2 - 1, (s + 1) / 5);
    const k = s % 2 ? 1 : -1;
    const curve = new THREE.QuadraticBezierCurve3(V(4.2 * k, 6.6, z0), V(0, 4.4, (z0 + z1) / 2), V(-4.2 * k, 6.6, z1));
    strand.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 50, 0.012, 6), mats.paper(C.olive)));
    for (let i = 1; i < 13; i++) {
      const b = new THREE.Mesh(bulbG, flameMaterial());
      b.position.copy(curve.getPoint(i / 13)).add(V(0, -0.12, 0));
      bulbs.push(b);
      strand.add(b);
    }
  }
  root.add(strand);

  const o = new THREE.Object3D();
  let lastSeat = -1;
  return {
    root,
    set(seated: number, lit: number, time: number, bloom: number) {
      flowers.grow(bloom);
      candles.forEach((c, i) => c.set(smooth(i * 0.075, i * 0.075 + 0.16, lit), time));
      lights.forEach((l, i) => { l.intensity = 7 * smooth(i * 0.16, i * 0.16 + 0.3, lit) * (1 + Math.sin(time * 7 + i * 2) * 0.04); });
      strand.visible = lit > 0.02;
      bulbs.forEach((b, i) => b.scale.setScalar(Math.max(smooth(i / 80, i / 80 + 0.2, lit) * (1 + Math.sin(time * 2 + i) * 0.07), 0.001)));
      if (seated === lastSeat) return;
      lastSeat = seated;
      seats.forEach((s, i) => {
        const p = smooth(s.at, s.at + 0.16, seated);
        const k = Math.max(p, 0.0001);
        const put = (m: THREE.InstancedMesh, idx: number, x: number, y: number, z: number, ry: number, sc: number) => {
          o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.scale.setScalar(sc); o.updateMatrix(); m.setMatrixAt(idx, o.matrix);
        };
        put(chairs, i, s.side * (2.02 + (1 - p) * 2.4), 0, s.z, s.side * -Math.PI / 2, 1.16 * k);
        const d = smooth(0.35, 1, p);
        const dk = Math.max(d, 0.0001);
        put(plates, i, s.side * 1.02, TABLE_H + 0.01, s.z, 0, dk);
        put(small, i, s.side * 1.02, TABLE_H + 0.02, s.z, 0, dk);
        put(glass, i, s.side * 0.7, TABLE_H + 0.01, s.z - 0.44 * s.side, 0, dk);
        put(wine, i, s.side * 0.7, TABLE_H + 0.01, s.z - 0.44 * s.side, 0, dk);
        put(cutlery, i * 2, s.side * 1.04, TABLE_H + 0.02, s.z + 0.5, Math.PI / 2, dk);
        put(cutlery, i * 2 + 1, s.side * 1.04, TABLE_H + 0.02, s.z - 0.5, Math.PI / 2, dk);
      });
      sets.forEach((m) => { m.instanceMatrix.needsUpdate = true; });
    },
  };
}
