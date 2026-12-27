import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const C = {
  cream: "#efe6d5",
  paper: "#f8f1e4",
  sageWash: "#d9d7c0",
  sage: "#a7b48f",
  moss: "#8b9a77",
  olive: "#56654d",
  pink: "#d79ba1",
  mauve: "#a64f5b",
  yellow: "#e7c36b",
  earth: "#bbaa92",
  ink: "#41493b",
};

// Seeded, so the garden grows the same way on every visit.
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// ——— surfaces ———

export type BladeParams = {
  length: number;
  width: number;
  /** angle from the axis at the base, radians */
  open: number;
  /** extra bend gathered toward the tip, radians */
  recurve: number;
  /** curvature across the blade */
  cup: number;
  ruffle: number;
  phase: number;
  baseRadius: number;
  /** 0 = lily tepal, 1 = leaf */
  leaf?: boolean;
};

const SEG_U = 30;
const SEG_V = 12;

export function bladeGeometry(segU = SEG_U, segV = SEG_V) {
  const g = new THREE.BufferGeometry();
  const n = (segU + 1) * (segV + 1);
  const uv = new Float32Array(n * 2);
  const idx: number[] = [];
  let k = 0;
  for (let i = 0; i <= segU; i++)
    for (let j = 0; j <= segV; j++) {
      uv[k++] = j / segV;
      uv[k++] = i / segU;
      if (i < segU && j < segV) {
        const a = i * (segV + 1) + j;
        const b = a + segV + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.userData = { segU, segV };
  return g;
}

// Bends a flat blade along its length, then curls it across its width.
export function shapeBlade(g: THREE.BufferGeometry, p: BladeParams) {
  const { segU, segV } = g.userData as { segU: number; segV: number };
  const pos = g.attributes.position as THREE.BufferAttribute;
  let r = p.baseRadius;
  let y = 0;
  const ds = p.length / segU;
  let k = 0;
  for (let i = 0; i <= segU; i++) {
    const u = i / segU;
    const a = p.open + p.recurve * Math.pow(u, 1.7);
    if (i > 0) {
      r += Math.sin(a) * ds;
      y += Math.cos(a) * ds;
    }
    const w = p.leaf
      ? p.width * Math.pow(Math.max(Math.sin(Math.PI * Math.pow(u, 0.8)), 0), 0.85) + 0.012 * (1 - u)
      : p.width * (0.34 * (1 - u) + Math.pow(Math.max(Math.sin(Math.PI * Math.pow(u, 0.82)), 0), 0.9));
    const nr = Math.cos(a);
    const ny = -Math.sin(a);
    for (let j = 0; j <= segV; j++) {
      const v = (j / segV) * 2 - 1;
      const kap = Math.max(p.cup, 0.001);
      const ang = kap * v * w;
      let inward = (1 - Math.cos(ang)) / kap;
      inward += p.ruffle * Math.sin(u * 15 + p.phase + v * 1.5) * v * v * smooth(0.05, 0.5, u);
      inward -= p.width * 0.16 * Math.exp(-(v * v) / 0.018) * (1 - u);
      pos.setXYZ(k++, Math.sin(ang) / kap, y - ny * inward, r - nr * inward);
    }
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

// ——— painted textures ———

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}

export function toTexture(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function blotches(ctx: CanvasRenderingContext2D, w: number, h: number, colors: string[], n: number, alpha: number, r: () => number) {
  for (let i = 0; i < n; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = (0.08 + r() * 0.35) * w;
    const g = ctx.createRadialGradient(x, y, rad * 0.15, x, y, rad);
    g.addColorStop(0, colors[Math.floor(r() * colors.length)]);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.globalAlpha = alpha * (0.4 + r() * 0.6);
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  ctx.globalAlpha = 1;
}

export function petalTexture(kind: "rose" | "deep" | "pale") {
  const [c, ctx] = canvas(256, 768);
  const r = rng(kind === "rose" ? 11 : kind === "deep" ? 23 : 37);
  const stops = {
    rose: ["#c9b878", "#b45c68", "#cf7e88", "#e0a3a8", "#ecc3c1", "#cf858d"],
    deep: ["#b9a062", "#93404d", "#a64f5b", "#bd6a75", "#d08d94", "#a64f5b"],
    pale: ["#d6cf98", "#d59aa0", "#e6bcbb", "#f0d5cf", "#f6e5da", "#e3b0b0"],
  }[kind];
  // v runs base (canvas bottom) to tip (canvas top)
  const g = ctx.createLinearGradient(0, 768, 0, 0);
  [0, 0.12, 0.34, 0.6, 0.86, 1].forEach((s, i) => g.addColorStop(s, stops[i]));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 768);
  blotches(ctx, 256, 768, [stops[1], stops[4], "#fbeee2"], 46, 0.28, r);
  for (const side of [0, 1]) {
    const e = ctx.createLinearGradient(side ? 256 : 0, 0, side ? 150 : 106, 0);
    e.addColorStop(0, "rgba(251,232,224,0.85)");
    e.addColorStop(1, "rgba(251,232,224,0)");
    ctx.fillStyle = e;
    ctx.fillRect(0, 0, 256, 640);
  }
  const mid = ctx.createLinearGradient(92, 0, 164, 0);
  mid.addColorStop(0, "rgba(140,52,68,0)");
  mid.addColorStop(0.5, kind === "pale" ? "rgba(180,90,102,0.45)" : "rgba(140,52,68,0.62)");
  mid.addColorStop(1, "rgba(140,52,68,0)");
  ctx.fillStyle = mid;
  ctx.fillRect(0, 60, 256, 708);
  ctx.strokeStyle = "rgb(130,48,64)";
  for (let i = 0; i < 26; i++) {
    const t = (i / 25) * 2 - 1;
    ctx.globalAlpha = 0.1 + r() * 0.16;
    ctx.lineWidth = 0.7 + r() * 1.1;
    ctx.beginPath();
    ctx.moveTo(128 + t * 60, 768);
    ctx.bezierCurveTo(128 + t * 140, 520, 128 + t * 150, 240, 128 + t * 40, 0);
    ctx.stroke();
  }
  ctx.fillStyle = "#7c2f3f";
  for (let i = 0; i < 90; i++) {
    const y = 768 * (1 - (0.1 + r() * 0.42));
    const x = 128 + (r() - 0.5) * 190 * (1 - (768 - y) / 1100);
    ctx.globalAlpha = 0.35 + r() * 0.4;
    ctx.beginPath();
    ctx.ellipse(x, y, 1.4 + r() * 2.2, 2.4 + r() * 3.4, 0, 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return toTexture(c);
}

export function leafTexture(kind: "moss" | "sage") {
  const [c, ctx] = canvas(192, 640);
  const r = rng(kind === "moss" ? 5 : 7);
  const g = ctx.createLinearGradient(0, 640, 0, 0);
  if (kind === "moss") {
    g.addColorStop(0, "#66755a");
    g.addColorStop(0.5, "#7f9070");
    g.addColorStop(1, "#9aa884");
  } else {
    g.addColorStop(0, "#8b9a77");
    g.addColorStop(0.6, "#a7b48f");
    g.addColorStop(1, "#c1c9a8");
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 192, 640);
  blotches(ctx, 192, 640, ["#c6cdaa", "#55664c", "#dcd9b8"], 40, 0.3, r);
  // the brand board stains its leaf edges with the lily's mauve
  blotches(ctx, 192, 240, ["#a64f5b"], 5, 0.32, r);
  ctx.strokeStyle = "#d5d9ba";
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(96, 640);
  ctx.lineTo(96, 0);
  ctx.stroke();
  ctx.strokeStyle = "#4d5c45";
  for (let i = 0; i < 24; i++) {
    const y = 630 - i * 27;
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = 1.2;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(96, y);
      ctx.quadraticCurveTo(96 + s * 50, y - 26, 96 + s * 96, y - 74);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  return toTexture(c);
}

export function paperBump() {
  const [c, ctx] = canvas(256, 256);
  const img = ctx.createImageData(256, 256);
  const r = rng(99);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 120 + r() * 70;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  ctx.globalAlpha = 0.25;
  ctx.strokeStyle = "#fff";
  for (let i = 0; i < 160; i++) {
    const x = r() * 256;
    const y = r() * 256;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + r() * 20 - 10, y + r() * 20 - 10, x + r() * 40 - 20, y + r() * 40 - 20);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ——— materials ———

export function makeMaterials() {
  const petal = (kind: "rose" | "deep" | "pale") => {
    const map = petalTexture(kind);
    return new THREE.MeshPhysicalMaterial({
      map,
      side: THREE.DoubleSide,
      roughness: 0.62,
      sheen: 0.7,
      sheenRoughness: 0.5,
      sheenColor: new THREE.Color("#ffdcd8"),
      // a little self-light stands in for sun passing through the petal
      emissive: new THREE.Color("#ffffff"),
      emissiveMap: map,
      emissiveIntensity: 0.16,
    });
  };
  const leaf = (kind: "moss" | "sage") =>
    new THREE.MeshStandardMaterial({ map: leafTexture(kind), side: THREE.DoubleSide, roughness: 0.7 });
  const bump = paperBump();
  const paper = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.92, bumpMap: bump, bumpScale: 0.6, ...extra });
  return {
    rose: petal("rose"),
    deep: petal("deep"),
    pale: petal("pale"),
    moss: leaf("moss"),
    sage: leaf("sage"),
    stamen: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
    stem: new THREE.MeshStandardMaterial({ color: "#7d8d6b", roughness: 0.7 }),
    paper,
  };
}
export type Materials = ReturnType<typeof makeMaterials>;

// ——— the lily ———

function tint(g: THREE.BufferGeometry, color: string) {
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return g;
}

export function stamenGeometry(spread: number, reach: number) {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const pistil = i === 6;
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const s = pistil ? 0.08 : spread;
    const len = pistil ? reach * 1.12 : reach * (0.92 + 0.08 * Math.sin(i * 2.3));
    const tip = new THREE.Vector3(Math.cos(a) * s * len, len, Math.sin(a) * s * len);
    const mid = new THREE.Vector3(Math.cos(a) * s * len * 0.28, len * 0.55, Math.sin(a) * s * len * 0.28);
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.05, 0), mid, tip);
    parts.push(tint(new THREE.TubeGeometry(curve, 14, pistil ? 0.026 : 0.017, 6).toNonIndexed(), pistil ? "#a7b48f" : "#e8d9a4"));
    const anther = pistil
      ? new THREE.SphereGeometry(0.062, 10, 8).scale(1, 0.7, 1)
      : new THREE.CapsuleGeometry(0.038, 0.15, 4, 8).rotateZ(Math.PI / 2 - 0.35).rotateY(-a + 0.6);
    anther.translate(tip.x, tip.y + 0.02, tip.z);
    parts.push(tint(anther.toNonIndexed(), pistil ? "#a64f5b" : "#e0ad45"));
  }
  return mergeGeometries(parts)!;
}

const tepal = (i: number, b: number): BladeParams => {
  const outer = i % 2 === 1;
  const wob = Math.sin(i * 2.7) * 0.09;
  return {
    length: outer ? 2.5 : 2.62,
    width: outer ? 0.4 : 0.56,
    open: lerp(0.02, 0.5 + wob * 0.6, b),
    recurve: lerp(-0.1, 1.72 + wob, smooth(0.15, 1, b)),
    cup: lerp(2.5, 0.75, b),
    ruffle: 0.075 * b,
    phase: i * 1.9,
    baseRadius: lerp(0.1, 0.13, b) + (outer ? 0.02 : 0),
  };
};

export class Lily {
  group = new THREE.Group();
  private petals: THREE.BufferGeometry[] = [];
  private pivots: THREE.Group[] = [];
  private stamens: THREE.Mesh;
  constructor(mats: Materials) {
    for (let i = 0; i < 6; i++) {
      const g = bladeGeometry(44, 18);
      const m = new THREE.Mesh(g, i % 2 ? mats.deep : mats.rose);
      m.castShadow = m.receiveShadow = true;
      const pivot = new THREE.Group();
      pivot.rotation.y = (i / 6) * Math.PI * 2;
      pivot.add(m);
      this.petals.push(g);
      this.pivots.push(pivot);
      this.group.add(pivot);
    }
    this.stamens = new THREE.Mesh(stamenGeometry(0.42, 1.85), mats.stamen);
    this.stamens.castShadow = true;
    const throat = new THREE.Mesh(new THREE.SphereGeometry(0.19, 20, 14), mats.stem);
    throat.position.y = -0.02;
    this.group.add(throat);
    this.group.add(this.stamens);
  }
  /** b: 0 bud → 1 open. flutter: extra life from wind and cursor. */
  set(b: number, time: number, flutter: number) {
    this.petals.forEach((g, i) => {
      const own = smooth(i * 0.055, 0.68 + i * 0.06, b);
      const p = tepal(i, own);
      p.open += Math.sin(time * 0.9 + i * 1.7) * 0.022 * own * (1 + flutter * 3);
      p.recurve += Math.sin(time * 1.3 + i * 2.1) * 0.05 * own * (1 + flutter * 2.5);
      p.phase += time * 0.25;
      shapeBlade(g, p);
    });
    const s = smooth(0.35, 0.95, b);
    this.stamens.scale.set(lerp(0.25, 1, s), lerp(0.6, 1, s), lerp(0.25, 1, s));
    this.stamens.rotation.z = Math.sin(time * 0.8) * 0.02;
  }
}

function bakedLily(bloom: number, segU = 16, segV = 6) {
  const inner: THREE.BufferGeometry[] = [];
  const outer: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const g = shapeBlade(bladeGeometry(segU, segV), tepal(i, bloom));
    g.rotateY((i / 6) * Math.PI * 2);
    (i % 2 ? outer : inner).push(g);
  }
  return { inner: mergeGeometries(inner)!, outer: mergeGeometries(outer)! };
}

function strawflower() {
  const parts: THREE.BufferGeometry[] = [];
  for (let ring = 0; ring < 5; ring++) {
    const n = 15 - ring * 2;
    for (let i = 0; i < n; i++) {
      const g = shapeBlade(bladeGeometry(5, 2), {
        length: 0.62 - ring * 0.075,
        width: 0.11,
        open: lerp(1.35, 0.25, ring / 4),
        recurve: -0.55,
        cup: 5,
        ruffle: 0,
        phase: 0,
        baseRadius: 0.05,
        leaf: true,
      });
      g.rotateY((i / n) * Math.PI * 2 + ring * 0.37);
      parts.push(g);
    }
  }
  return mergeGeometries(parts)!;
}

export function eucalyptus() {
  const leaves: THREE.BufferGeometry[] = [
    new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(0, 2.4, 0)), 2, 0.018, 6),
  ];
  for (let i = 0; i < 9; i++) {
    const y = 0.25 + i * 0.24;
    const size = 0.36 - i * 0.024;
    for (const s of [0, Math.PI]) {
      const g = shapeBlade(bladeGeometry(6, 4), {
        length: size, width: size * 0.46, open: 1.05, recurve: 0.25, cup: 1, ruffle: 0, phase: 0, baseRadius: 0.02, leaf: true,
      });
      g.rotateY(s + i * 1.45);
      g.translate(0, y, 0);
      leaves.push(g);
    }
  }
  return mergeGeometries(leaves)!;
}

// ——— arrangements ———

export type Kind = "lily" | "half" | "bud" | "pale" | "straw" | "gold" | "leaf" | "sage" | "euc";

export function makeSeeds(mats: Materials) {
  const open = bakedLily(0.96);
  const half = bakedLily(0.52);
  const bud = bakedLily(0.05, 12, 6);
  const stamens = stamenGeometry(0.42, 1.85);
  const straw = strawflower();
  const leaf = shapeBlade(bladeGeometry(14, 6), {
    length: 2.3, width: 0.36, open: 0.45, recurve: 0.95, cup: 1.4, ruffle: 0.03, phase: 1, baseRadius: 0.03, leaf: true,
  });
  const strawPink = new THREE.MeshStandardMaterial({ color: "#d79ba1", side: THREE.DoubleSide, roughness: 0.55 });
  const strawGold = new THREE.MeshStandardMaterial({ color: "#e7c36b", side: THREE.DoubleSide, roughness: 0.55 });
  const parts: Record<Kind, [THREE.BufferGeometry, THREE.Material][]> = {
    lily: [[open.inner, mats.rose], [open.outer, mats.deep], [stamens, mats.stamen]],
    half: [[half.inner, mats.rose], [half.outer, mats.deep]],
    bud: [[bud.inner, mats.pale], [bud.outer, mats.rose]],
    pale: [[open.inner, mats.pale], [open.outer, mats.pale], [stamens, mats.stamen]],
    straw: [[straw, strawPink]],
    gold: [[straw, strawGold]],
    leaf: [[leaf, mats.moss]],
    sage: [[leaf, mats.sage]],
    euc: [[eucalyptus(), mats.sage]],
  };
  return parts;
}
export type Seeds = ReturnType<typeof makeSeeds>;

const UP = new THREE.Vector3(0, 1, 0);

// Collects placements by kind, then draws each kind in one call. Every stem
// carries a birthday (0–1) so an arrangement can grow in along the scroll.
export class Arrangement {
  private items = new Map<Kind, { m: THREE.Matrix4; at: number }[]>();
  private meshes: { mesh: THREE.InstancedMesh; list: { m: THREE.Matrix4; at: number }[] }[] = [];
  private last = -1;

  add(kind: Kind, pos: THREE.Vector3, dir: THREE.Vector3, scale: number, spin: number, at = 0) {
    const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
    q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, spin));
    const m = new THREE.Matrix4().compose(pos, q, new THREE.Vector3(scale, scale, scale));
    if (!this.items.has(kind)) this.items.set(kind, []);
    this.items.get(kind)!.push({ m, at });
  }

  build(parent: THREE.Object3D, seeds: Seeds, shadows = true) {
    this.items.forEach((list, kind) => {
      for (const [geo, mat] of seeds[kind]) {
        const mesh = new THREE.InstancedMesh(geo, mat, list.length);
        mesh.castShadow = mesh.receiveShadow = shadows;
        mesh.frustumCulled = false;
        list.forEach((it, i) => mesh.setMatrixAt(i, it.m));
        parent.add(mesh);
        this.meshes.push({ mesh, list });
      }
    });
    return this;
  }

  grow(g: number) {
    const v = Math.round(g * 500) / 500;
    if (v === this.last) return;
    this.last = v;
    const tmp = new THREE.Matrix4();
    const sc = new THREE.Matrix4();
    for (const { mesh, list } of this.meshes) {
      list.forEach((it, i) => {
        const s = Math.max(smooth(it.at * 0.75, it.at * 0.75 + 0.25, v), 0.0001);
        tmp.multiplyMatrices(it.m, sc.makeScale(s, s, s));
        mesh.setMatrixAt(i, tmp);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

// Winds foliage and blooms along a curve, facing mostly outward from `center`.
export function garland(
  a: Arrangement,
  curve: THREE.Curve<THREE.Vector3>,
  opts: { n: number; scale: number; seed: number; outward: (p: THREE.Vector3, t: number) => THREE.Vector3; front: THREE.Vector3; blooms?: number; spread?: number; start?: number; end?: number },
) {
  const r = rng(opts.seed);
  const spread = opts.spread ?? 0.3;
  const s0 = opts.start ?? 0;
  const s1 = opts.end ?? 1;
  for (let i = 0; i < opts.n; i++) {
    const t = clamp01((i + r() * 0.8) / opts.n);
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const out = opts.outward(p, t);
    const jitter = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(spread * 2);
    const pos = p.clone().add(jitter);
    const at = lerp(s0, s1, t);
    const dir = out.clone().multiplyScalar(0.7 + r()).add(tan.clone().multiplyScalar((r() - 0.3) * 1.5)).add(opts.front.clone().multiplyScalar(r() * 1.1));
    const pick = r();
    a.add(pick < 0.5 ? "leaf" : pick < 0.82 ? "sage" : "euc", pos, dir, opts.scale * (0.55 + r() * 0.55), r() * 6.28, at);
    if (r() < (opts.blooms ?? 0.45)) {
      const f = opts.front.clone().multiplyScalar(1 + r()).add(out.clone().multiplyScalar(0.5 + r() * 0.7)).add(jitter);
      const k = r();
      const kind: Kind = k < 0.4 ? "lily" : k < 0.55 ? "half" : k < 0.7 ? "pale" : k < 0.8 ? "bud" : k < 0.92 ? "straw" : "gold";
      const small = kind === "straw" || kind === "gold";
      a.add(kind, pos.clone().add(opts.front.clone().multiplyScalar(spread * 0.6)), f, opts.scale * (small ? 0.6 + r() * 0.3 : 0.32 + r() * 0.2), r() * 6.28, Math.min(at + 0.06, 1));
    }
  }
}
