import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Arrangement, bladeGeometry, clamp01, Lily, lerp, makeMaterials, makeSeeds, rng, shapeBlade, smooth } from "./flora";
import { archFrame, archGarland, dioramas, gifts, longTable, mailer, shadowed, type Art, type Fonts } from "./props";

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// The camera's walk. `t` counts sections: 0 hero, 1 nature, 2 box, 3 garden, 4–5 rsvp.
// `side` slides the subject across a wide screen to clear room for the words;
// `lift` does the same vertically on a phone, where `back` also steps away.
type Key = { t: number; pos: THREE.Vector3; look: THREE.Vector3; side?: number; down?: number; lift?: number; back?: number };
const KEYS: Key[] = [
  { t: 0, pos: V(0, 2.5, 8.4), look: V(0, 2.35, 0), side: 0.53, lift: 0.5, back: 1.55 },
  { t: 0.34, pos: V(-0.7, 2.9, 5.4), look: V(0, 2.5, 0), side: 0.2, lift: 0.2, back: 1.3 },
  { t: 0.62, pos: V(-1.1, 4.4, 1.2), look: V(-0.2, 4.2, -14) },
  { t: 1.0, pos: V(0, 4.5, -4.2), look: V(0, 4.45, -18), back: 1.45 },
  { t: 1.24, pos: V(0, 4.4, -5.6), look: V(0, 4.3, -18), back: 1.45 },
  { t: 1.33, pos: V(0, 3.6, -17), look: V(-2, 2.8, -32) },
  { t: 1.42, pos: V(-3.9, 2.8, -22.6), look: V(-3.5, 2.45, -32), side: 0.42, lift: 0.4, back: 1.25 },
  { t: 1.55, pos: V(-3.1, 2.7, -23.1), look: V(-3.5, 2.45, -32), side: 0.42, lift: 0.4, back: 1.25 },
  { t: 1.64, pos: V(4.4, 2.8, -34.6), look: V(4, 2.45, -44), side: -0.42, lift: 0.4, back: 1.25 },
  { t: 1.76, pos: V(3.6, 2.7, -35.1), look: V(4, 2.45, -44), side: -0.42, lift: 0.4, back: 1.25 },
  { t: 1.84, pos: V(-3.4, 2.8, -46.6), look: V(-3, 2.45, -56), side: 0.42, lift: 0.4, back: 1.25 },
  { t: 1.95, pos: V(-2.6, 2.7, -47.1), look: V(-3, 2.45, -56), side: 0.42, lift: 0.4, back: 1.25 },
  { t: 2.02, pos: V(4.6, 4.4, -60), look: V(0.5, 1.6, -80) },
  { t: 2.07, pos: V(1.4, 3.7, -69), look: V(0, 1.1, -80), down: 0.42, lift: -0.4, back: 1.35 },
  { t: 2.18, pos: V(-0.8, 3.7, -69.4), look: V(0, 1.1, -80), down: 0.42, lift: -0.4, back: 1.35 },
  { t: 2.27, pos: V(0, 4.3, -69.2), look: V(0, 2.7, -80), lift: 0.3, back: 1.3 },
  { t: 2.84, pos: V(0, 4.1, -69.6), look: V(0, 2.7, -80), lift: 0.3, back: 1.3 },
  { t: 2.9, pos: V(0, 4.0, -67.6), look: V(0, 2.6, -80), down: 0.22, lift: -0.2, back: 1.5 },
  { t: 2.98, pos: V(0, 4.1, -67), look: V(0, 2.7, -80), down: 0.22, lift: -0.2, back: 1.5 },
  { t: 3.05, pos: V(0, 7.2, -91), look: V(0, 1.4, -106), down: 0.4, lift: -0.35, back: 1.15 },
  { t: 3.22, pos: V(0, 6, -92.5), look: V(0, 1.4, -106), down: 0.4, lift: -0.35, back: 1.15 },
  { t: 3.36, pos: V(-4.4, 3.7, -95.2), look: V(0, 1.7, -105), side: 0.38, lift: 0.35, back: 1.15 },
  { t: 3.54, pos: V(-4.6, 3.3, -99.5), look: V(0, 1.7, -109), side: 0.38, lift: 0.35, back: 1.15 },
  { t: 3.64, pos: V(4.6, 3.3, -102), look: V(0, 1.7, -111.5), side: -0.38, lift: 0.35, back: 1.15 },
  { t: 3.8, pos: V(4.4, 3.6, -105.5), look: V(0, 1.7, -115), side: -0.38, lift: 0.35, back: 1.15 },
  { t: 3.92, pos: V(0.6, 4.5, -108.5), look: V(0, 1.7, -119) },
  { t: 4.3, pos: V(0, 6.4, -119), look: V(0, 6, -135) },
  { t: 5, pos: V(0, 3.2, -136), look: V(0, 3.2, -150) },
];

// The page's paper, warming toward dusk at the table. Always light.
const SKY: [number, string][] = [
  [0, "#efe6d5"], [1.1, "#ece5d0"], [1.45, "#e6e4ce"], [1.7, "#f0ddd2"], [1.9, "#f1e2c4"],
  [2.1, "#efe6d5"], [2.9, "#efdcd2"], [3.1, "#f1dfc8"], [3.6, "#efcfb2"], [4, "#efd6bf"], [4.7, "#efe6d5"], [5, "#efe6d5"],
];

const HERO = V(0, 2.35, 0);
const NICHES = [V(-3.5, 0, -32), V(4, 0, -44), V(-3, 0, -56)];
const NICHE_T: [number, number][] = [[1.27, 1.5], [1.55, 1.73], [1.75, 1.93]];
const BOX_Z = -80;
const TABLE_Z = -112;
export const GIFT_START = 0.27;
export const GIFT_STEP = 0.096;

const GLOBAL_FOV = 34;
const PETALS = 150;

type Rect = { left: number; top: number; width: number; height: number };

export class World {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(GLOBAL_FOV, 1, 0.1, 90);
  private sun = new THREE.DirectionalLight("#fff1da", 2.5);
  private fill = new THREE.HemisphereLight("#fff8ec", "#d8c9ac", 1.5);
  private shade = new THREE.ShadowMaterial({ color: "#6b5a44", opacity: 0.22 });
  private lily: Lily;
  private lilyRoot = new THREE.Group();
  private bed = new Arrangement();
  private shoots: THREE.BufferGeometry[] = [];
  private rooms: ReturnType<typeof dioramas>;
  private box: ReturnType<typeof mailer>;
  private gifts: ReturnType<typeof gifts>;
  private table: ReturnType<typeof longTable>;
  private gate = new THREE.Group();
  private gateFlowers: Arrangement;
  private invite = new THREE.Group();
  private inviteFlowers: Arrangement;
  private stations: { root: THREE.Object3D; from: number; to: number }[] = [];
  private petals: THREE.InstancedMesh;
  private drift: { seed: THREE.Vector3; spin: number; size: number; off: THREE.Vector3; vel: THREE.Vector3 }[] = [];
  private ray = new THREE.Raycaster();
  private targets: THREE.Mesh[] = [];
  private hover = [0, 0, 0];
  private pointer = new THREE.Vector2(0, 0);
  private lean = new THREE.Vector2(0, 0);
  private gust = 0;
  private pace = 1 / 60;
  private skyA = new THREE.Color();
  private skyB = new THREE.Color();
  private pos = new THREE.Vector3();
  private look = new THREE.Vector3();
  private w = 1;
  private h = 1;

  constructor(canvas: HTMLCanvasElement, art: Art, fonts: Fonts, private small: boolean) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" }));
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.04;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.5 : 1.75));

    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.32;
    pm.dispose();
    this.scene.fog = new THREE.Fog("#efe6d5", 13, 36);

    const s = this.sun;
    s.castShadow = true;
    s.shadow.mapSize.setScalar(small ? 1024 : 2048);
    s.shadow.camera.near = 1;
    s.shadow.camera.far = 44;
    s.shadow.normalBias = 0.035;
    s.shadow.radius = 5;
    this.scene.add(s, s.target, this.fill);

    const mats = makeMaterials();
    const seeds = makeSeeds(mats);

    // Only shadows land on the page; the paper itself is the CSS behind.
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 220), this.shade);
    ground.rotation.x = -Math.PI / 2;
    ground.position.z = -75;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // ——— the lily ———
    const hero = new THREE.Group();
    this.lily = new Lily(mats);
    this.lilyRoot.position.copy(HERO);
    this.lilyRoot.add(this.lily.group);
    hero.add(this.lilyRoot);
    const stem = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 2.35, 0), V(0.05, 1.7, -0.75), V(0.15, 0.2, -1), V(0, -2.4, -0.7)]), 40, 0.075, 12),
      mats.stem,
    );
    hero.add(shadowed(stem));
    const q = rng(29);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * 6.283 + q() * 0.3;
      this.bed.add(i % 3 === 0 ? "sage" : "leaf", V(Math.cos(a) * 0.25, 1.35 + Math.sin(a) * 0.4, -1.1 - q() * 0.5), V(Math.cos(a) * 1.5, Math.sin(a) * 0.9 + 0.15, 0.05 - q() * 0.5), 1.0 + q() * 0.5, q() * 0.5 + a, i / 30);
    }
    ([["bud", 2.5, 3.3, -1.3, 0.62], ["half", -2.5, 3.7, -1.9, 0.6], ["pale", 2.5, 0.35, -1.2, 0.6], ["bud", -1.5, 4.7, -2.2, 0.5], ["euc", 1.5, 3.4, -1.7, 1.1], ["euc", -2, 0.8, -1.4, 1.1], ["lily", -2.3, 0.2, -1.6, 0.48]] as const).forEach(([k, x, y, z, sc], i) => {
      this.bed.add(k, V(x, y, z), V(x * 0.35, (y - 2) * 0.35 + 0.3, 1), sc, i, 0.35 + i * 0.08);
      const c = new THREE.QuadraticBezierCurve3(V(0, -1, -1.2), V(x * 0.3, y * 0.4 + 0.4, z), V(x, y, z));
      const shoot = new THREE.TubeGeometry(c, 30, 0.035, 8);
      this.shoots.push(shoot);
      hero.add(shadowed(new THREE.Mesh(shoot, mats.stem)));
    });
    this.bed.build(hero, seeds);

    // ——— the arch you walk through ———
    this.gate.position.set(0, 0, -18);
    this.gate.add(shadowed(archFrame(mats, 8.6, 9, 0.34, 0.8)));
    this.gateFlowers = archGarland(seeds, this.gate, 8.9, 9.15, { n: small ? 90 : 150, scale: 0.74, seed: 51, spread: 0.3, blooms: 0.5, z: 0.15 });

    // ——— plants, spaces, people ———
    this.rooms = dioramas(mats, seeds);
    this.rooms.forEach((d, i) => {
      d.root.position.copy(NICHES[i]);
      const hit = new THREE.Mesh(new THREE.BoxGeometry(3.6, 5, 1.5));
      hit.position.set(0, 2.5, -0.5);
      hit.visible = false;
      d.root.add(hit);
      this.targets.push(hit);
    });

    // ——— the box ———
    const boxRoot = new THREE.Group();
    boxRoot.position.z = BOX_Z;
    this.box = mailer(mats, seeds, art, fonts);
    this.gifts = gifts(mats, seeds, art, fonts);
    boxRoot.add(this.box.root, ...this.gifts.map((g) => g.root));

    // ——— the table ———
    this.table = longTable(mats, seeds);
    this.table.root.position.z = TABLE_Z;

    // ——— the invitation ———
    this.invite.add(shadowed(archFrame(mats, 3, 4.7, 0.1, 0.2)));
    this.inviteFlowers = archGarland(seeds, this.invite, 3.1, 4.75, { n: 86, scale: 0.36, seed: 88, spread: 0.13, blooms: 0.5, z: 0.1 });

    this.stations = [
      { root: hero, from: -1, to: 0.85 },
      { root: this.gate, from: 0.2, to: 1.36 },
      { root: this.rooms[0].root, from: 1.2, to: 1.68 },
      { root: this.rooms[1].root, from: 1.42, to: 1.86 },
      { root: this.rooms[2].root, from: 1.62, to: 2.05 },
      { root: boxRoot, from: 1.94, to: 3.04 },
      { root: this.table.root, from: 2.96, to: 4.5 },
      { root: this.invite, from: 3.95, to: 9 },
    ];
    this.stations.forEach((st) => this.scene.add(st.root));

    // ——— loose petals ———
    const pg = shapeBlade(bladeGeometry(8, 4), { length: 0.34, width: 0.09, open: 0.2, recurve: 1.1, cup: 4, ruffle: 0, phase: 0, baseRadius: 0, leaf: true });
    pg.center();
    this.petals = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7, emissive: "#d79ba1", emissiveIntensity: 0.1 }), PETALS);
    this.petals.frustumCulled = false;
    const pr = rng(7);
    const tones = ["#d79ba1", "#e6bcbb", "#a64f5b", "#f1d9cf", "#a7b48f", "#e7c36b", "#d79ba1"].map((c) => new THREE.Color(c));
    for (let i = 0; i < PETALS; i++) {
      this.drift.push({ seed: V(pr(), pr(), pr()), spin: pr() * 6.28, size: 0.55 + pr() * 0.8, off: V(0, 0, 0), vel: V(0, 0, 0) });
      this.petals.setColorAt(i, tones[Math.floor(pr() * tones.length)]);
    }
    this.scene.add(this.petals);
  }

  /** Compile every shader and upload every texture before the curtain lifts. */
  async warm() {
    this.stations.forEach((s) => (s.root.visible = true));
    await this.renderer.compileAsync(this.scene, this.camera);
    // one frame with nothing culled, so no scene uploads for the first time mid-scroll
    const culled: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (o.frustumCulled) culled.push(o);
      o.frustumCulled = false;
    });
    this.renderer.render(this.scene, this.camera);
    culled.forEach((o) => (o.frustumCulled = true));
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.renderer.setSize(w, h, false);
  }

  point(x: number, y: number) {
    const nx = (x / this.w) * 2 - 1;
    const ny = -((y / this.h) * 2 - 1);
    this.gust = Math.min(1, this.gust + Math.hypot(nx - this.pointer.x, ny - this.pointer.y) * 1.2);
    this.pointer.set(nx, ny);
  }

  private place(T: number, time: number) {
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1].t <= T) i++;
    const a = KEYS[i];
    const b = KEYS[i + 1];
    const k = smooth(a.t, b.t, T);
    const wide = smooth(0.85, 1.25, this.w / this.h);
    this.pos.lerpVectors(a.pos, b.pos, k);
    this.look.lerpVectors(a.look, b.look, k);
    const back = lerp(lerp(a.back ?? 1, b.back ?? 1, k), 1, wide);
    this.pos.sub(this.look).multiplyScalar(back).add(this.look);
    this.pos.x += this.lean.x * 0.35 + Math.sin(time * 0.31) * 0.06;
    this.pos.y += this.lean.y * 0.2 + Math.sin(time * 0.43) * 0.05;
    const c = this.camera;
    c.position.copy(this.pos);
    c.lookAt(this.look);
    c.aspect = this.w / this.h;
    const side = lerp(a.side ?? 0, b.side ?? 0, k) * wide;
    const up = lerp(lerp(a.lift ?? 0, b.lift ?? 0, k), -lerp(a.down ?? 0, b.down ?? 0, k), wide);
    c.setViewOffset(this.w, this.h, (-side * this.w) / 2, (up * this.h) / 2, this.w, this.h);
    c.updateMatrixWorld();
  }

  /** Returns the page color for this moment. */
  frame(T: number, intro: number, time: number, dt: number, card: Rect | null) {
    // on a slower machine, trade sharpness for smoothness
    this.pace = lerp(this.pace, dt, 0.04);
    const px = this.renderer.getPixelRatio();
    if (this.pace > 1 / 42 && px > 1) {
      this.renderer.setPixelRatio(Math.max(1, px - 0.25));
      this.pace = 1 / 60;
    }
    this.lean.lerp(this.pointer, 1 - Math.exp(-dt * 3));
    this.gust *= Math.exp(-dt * 1.6);
    this.stations.forEach((s) => (s.root.visible = T >= s.from && T <= s.to));
    this.place(T, time);

    // paper and light
    let n = 0;
    while (n < SKY.length - 2 && SKY[n + 1][0] <= T) n++;
    this.skyA.set(SKY[n][1]).lerp(this.skyB.set(SKY[n + 1][1]), smooth(SKY[n][0], SKY[n + 1][0], T));
    (this.scene.fog as THREE.Fog).color.copy(this.skyA);
    const dusk = smooth(3.2, 3.6, T) * (1 - smooth(4.1, 4.7, T));
    this.sun.intensity = lerp(2.5, 1.35, dusk);
    this.sun.color.set("#fff1da").lerp(this.skyB.set("#ffc994"), dusk);
    this.fill.intensity = lerp(1.5, 1.05, dusk);
    const span = T > 2.95 && T < 4.4 ? 15 : T > 0.85 && T < 1.3 ? 11 : 7;
    const sc = this.sun.shadow.camera;
    if (sc.right !== span) {
      sc.left = sc.bottom = -span;
      sc.right = sc.top = span;
      sc.updateProjectionMatrix();
    }
    const focus = this.look;
    this.sun.target.position.set(focus.x, 1.5, focus.z);
    this.sun.position.set(focus.x + 6, 12, focus.z + 9.5);

    // lily: opens on load, turns with the scroll, leans to the cursor
    if (T < 0.86) {
      const b = 0.07 + 0.86 * smooth(0.05, 0.92, intro) + 0.07 * smooth(0, 0.4, T);
      this.lily.set(b, time, this.gust);
      this.bed.grow(smooth(0, 1, intro));
      // each stalk climbs just ahead of its flower
      this.shoots.forEach((g, i) => g.setDrawRange(0, Math.floor(30 * smooth(0.05 + i * 0.05, 0.42 + i * 0.05, intro)) * 48));
      const g = this.lilyRoot;
      g.rotation.set(1.02 - this.lean.y * 0.16, 0, -0.2 - this.lean.x * 0.2);
      this.lily.group.rotation.y = -0.5 + smooth(0, 1, intro) * 0.7 + T * 1.5 + Math.sin(time * 0.25) * 0.06;
      g.scale.setScalar(lerp(0.7, 1, smooth(0, 0.8, intro)));
    }
    this.gateFlowers.grow(smooth(0.4, 0.96, T));
    this.shade.opacity = 0.22 * smooth(0.55, 0.95, T); // the lily floats; the ground arrives with the arch

    this.ray.setFromCamera(this.pointer, this.camera);
    const hit = this.ray.intersectObjects(this.targets, false)[0]?.object;
    this.rooms.forEach((d, i) => {
      this.hover[i] = lerp(this.hover[i], hit === this.targets[i] ? 1 : 0, 1 - Math.exp(-dt * 5));
      if (!d.root.visible) return;
      const h = this.hover[i];
      d.update(smooth(NICHE_T[i][0], NICHE_T[i][1], T), time, h);
      d.root.rotation.y = this.lean.x * 0.12 * (0.4 + h);
      d.root.rotation.x = -this.lean.y * 0.05 * h;
      d.root.scale.setScalar(1 + h * 0.035);
    });

    if (T > 1.93 && T < 3.05) this.unbox(T - 2, time);
    if (T > 2.95 && T < 4.51) this.table.set(smooth(2.99, 3.32, T), smooth(3.2, 3.55, T), time, smooth(2.96, 3.2, T));

    if (T > 3.95 && card) this.frameCard(card, smooth(4.3, 4.95, T));
    this.scatter(T, intro, time, dt);
    this.renderer.render(this.scene, this.camera);
    return this.skyA;
  }

  private unbox(p: number, time: number) {
    const open = smooth(0.185, 0.265, p) + Math.sin(time * 0.8) * 0.006;
    this.box.set(open, smooth(0.13, 0.2, p));
    const wide = smooth(0.85, 1.25, this.w / this.h);
    const all = smooth(0.85, 0.93, p);
    this.gifts.forEach((g, i) => {
      const a = GIFT_START + i * GIFT_STEP;
      const on = smooth(a - 0.028, a + 0.022, p) * (1 - smooth(a + GIFT_STEP - 0.03, a + GIFT_STEP + 0.016, p));
      const f = i - 2.5;
      const arc = smooth(i * 0.06, 0.7 + i * 0.06, all);
      const k = Math.max(on, arc);
      const hop = Math.sin(Math.PI * k) * 0.9;
      const show = arc > on ? V(f * lerp(0.78, 1.42, wide), 4.35 - Math.abs(f) * Math.abs(f) * 0.17, 0.9 + Math.abs(f) * 0.1) : V((i % 2 ? -0.62 : 0.5) * wide, 3.15, 3.5);
      g.root.position.lerpVectors(g.rest, show, k);
      g.root.position.y += hop + Math.sin(time * 0.9 + i) * 0.05 * k;
      const tiltX = -this.lean.y * 0.4 * k;
      const tiltY = this.lean.x * 0.55 * k + Math.sin(time * 0.6 + i) * 0.09 * k + (1 - k) * Math.PI * 1.2 * (k > 0 ? 1 : 0);
      g.root.rotation.set(lerp(g.restRot.x, tiltX, k), lerp(g.restRot.y, tiltY, k), lerp(g.restRot.z, -f * 0.09 * arc, k));
      g.root.scale.setScalar(lerp(g.size, arc > on ? lerp(0.42, 0.62, wide) : lerp(0.82, 1, wide), k));
      // hidden under the tissue until its turn
      g.root.visible = open > 0.05;
      g.live?.(time, k);
    });
  }

  // Hangs the floral arch around the real form, wherever the page puts it.
  private frameCard(r: Rect, grow: number) {
    const d = 13;
    const at = (x: number, y: number) => {
      const v = V((x / this.w) * 2 - 1, -((y / this.h) * 2 - 1), 0.5).unproject(this.camera).sub(this.camera.position).normalize();
      return v.multiplyScalar(d / v.dot(this.camera.getWorldDirection(new THREE.Vector3()))).add(this.camera.position);
    };
    const tl = at(r.left, r.top);
    const tr = at(r.left + r.width, r.top);
    const s = tl.distanceTo(tr) / 3;
    // the card grows and shrinks with the form; let the arch follow a little
    const tall = Math.min(1.12, Math.max(0.85, ((r.height / r.width) * 3) / 4.6));
    this.invite.scale.set(s, s * tall, s);
    this.invite.quaternion.copy(this.camera.quaternion);
    this.invite.position.copy(tl).add(tr).multiplyScalar(0.5);
    this.invite.translateY(-4.7 * s * tall);
    this.inviteFlowers.grow(grow);
  }

  private scatter(T: number, intro: number, time: number, dt: number) {
    const o = new THREE.Object3D();
    const c = this.camera.position;
    const box = V(16, 10, 15);
    const burst = 1 - smooth(0.25, 1, intro);
    const amount = T < 0.9 ? 1 : T > 4.2 ? 0.7 : 0.3;
    const dir = this.ray.ray;
    const near = new THREE.Vector3();
    this.drift.forEach((p, i) => {
      const wrap = (v: number, m: number) => ((v % m) + m) % m;
      const x = c.x - box.x / 2 + wrap(p.seed.x * box.x + Math.sin(time * 0.3 + p.spin) * 0.8 + time * 0.12 - c.x, box.x);
      const y = c.y - box.y / 2 + wrap(p.seed.y * box.y - time * (0.22 + p.size * 0.14) - c.y, box.y);
      const z = c.z - 2.4 - wrap(p.seed.z * box.z + c.z, box.z);
      o.position.set(x, y, z);
      if (burst > 0) o.position.lerp(near.set(HERO.x, HERO.y + 0.3, HERO.z + 0.6), burst);
      o.position.add(p.off);
      // the cursor stirs the air
      dir.closestPointToPoint(o.position, near);
      const d = near.distanceTo(o.position);
      if (d < 1.3 && this.gust > 0.02) p.vel.add(o.position.clone().sub(near).normalize().multiplyScalar((1.3 - d) * this.gust * dt * 26));
      p.vel.addScaledVector(p.off, -dt * 1.4).multiplyScalar(Math.exp(-dt * 1.9));
      p.off.addScaledVector(p.vel, dt);
      const sp = time * (0.5 + p.size * 0.4) + p.spin + p.off.length() * 2;
      o.rotation.set(sp, sp * 0.7, p.spin);
      // fade in from the edges of the volume, so nothing pops
      const ez = clamp01((c.z - 2.4 - z) / 2) * clamp01((box.z - (c.z - 2.4 - z)) / 3);
      const ey = clamp01((box.y / 2 - Math.abs(y - c.y)) / 1);
      o.scale.setScalar(Math.max(p.size * ez * ey * smooth(0.2, 0.4, intro) * (i / PETALS < amount ? 1 : 0), 0.0001));
      o.updateMatrix();
      this.petals.setMatrixAt(i, o.matrix);
    });
    this.petals.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.scene.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      for (const mat of [mesh.material].flat()) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
        mat.dispose();
      }
    });
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }
}
