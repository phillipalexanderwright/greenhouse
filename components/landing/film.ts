// The rendered scenes, scrubbed by scroll. Frames live in /public/landing/{d,p}/{clip}/000.webp;
// the Blender sources are kept outside the app in look-test/blender.

// `T` is section index + progress (0 hero, 1 nature, 2 box, 3 garden, 4 rsvp).
// Each clip owns [from, to]. `cut` is how it arrives: `pan` slides in as if the camera moved along
// the wall, `leaves` hides the change behind foliage passing the lens; before/after are its reach in T.
type Cut = { how: "pan" | "leaves"; before: number; after: number; flip?: boolean };
type Clip = {
  name: string;
  n: number;
  from: number;
  to: number;
  cut?: Cut;
  right?: boolean;
  top?: "p" | "d" | "pd";
  /** [T, frame] stops, for a clip whose camera travels and rests; phones get every frame of it */
  keys?: [number, number][];
};
// The box is one take: the lid opens, then six stops along the table, then the gift.
// Frame counts match take.py; GIFT_START / GIFT_STEP / GIFT_REST match app/welcome/page.tsx.
const stops = [0, 1, 2, 3, 4, 5].flatMap((i): [number, number][] => [
  [2.27 + i * 0.098, 51 + i * 21],
  [2.323 + i * 0.098, 56 + i * 21],
]);
const CLIPS: Clip[] = [
  { name: "hero", n: 72, from: 0, to: 0.8 },
  { name: "nature", n: 36, from: 0.8, to: 1.3, top: "p", cut: { how: "pan", before: 0.17, after: 0.17 } },
  { name: "plants", n: 28, from: 1.3, to: 1.555, right: true, cut: { how: "pan", before: 0.045, after: 0.045 } },
  { name: "spaces", n: 28, from: 1.555, to: 1.795, right: false, cut: { how: "pan", before: 0.04, after: 0.04 } },
  { name: "people", n: 28, from: 1.795, to: 2, right: true, top: "d", cut: { how: "leaves", before: 0.045, after: 0.045 } },
  {
    name: "table", n: 192, from: 2, to: 3,
    cut: { how: "leaves", before: 0.045, after: 0.027, flip: true },
    keys: [[2, 0], [2.03, 1], [2.225, 35], ...stops, [2.858, 177], [3, 191]],
  },
  { name: "garden", n: 36, from: 3, to: 3.315, top: "pd", cut: { how: "leaves", before: 0.027, after: 0.045 } },
  { name: "seat", n: 28, from: 3.315, to: 3.615, right: true, top: "d", cut: { how: "leaves", before: 0.045, after: 0.045, flip: true } },
  { name: "clay", n: 28, from: 3.615, to: 3.94, right: false, top: "d", cut: { how: "leaves", before: 0.045, after: 0.045 } },
];
// The leaf bank: 16 frames, each `STEP` of the picture's width further along (see pass.py).
const LEAVES: Clip = { name: "leaves", n: 16, from: 0, to: 0, keys: [] };
const STEP = { d: 0.2133, p: 0.2556 };
// hero frames before this one are the flower opening, played once on load
const OPENED = 43;
const AHEAD = 14;
const LEAD = 0.7;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));

// how far two panning pictures overlap, as part of the screen
const OVERLAP = 0.22;
const through = (at: number, c: Cut, T: number) => clamp(T < at ? (0.5 * (T - at + c.before)) / c.before : 0.5 + (0.5 * (T - at)) / c.after);
const along = (keys: [number, number][], T: number) => {
  const i = Math.max(1, keys.findIndex(([t]) => t > T));
  const [[a, x], [b, y]] = T >= keys.at(-1)![0] ? [keys.at(-2)!, keys.at(-1)!] : [keys[i - 1], keys[i]];
  return x + (y - x) * clamp((T - a) / (b - a));
};

type Reel = Clip & { blobs: (Blob | undefined)[]; frames: Map<number, ImageBitmap>; asked: number; busy: Set<number>; last: number };

export class Film {
  private ctx: CanvasRenderingContext2D;
  private set: "d" | "p" = "d";
  private reels: Reel[] = [];
  private leaves!: Reel;
  private drawn = "";

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d", { alpha: true })!;
  }

  resize(w: number, h: number) {
    const dpr = Math.min(window.devicePixelRatio || 1, w < 700 ? 2 : 1.5);
    const cw = Math.round(w * dpr);
    const ch = Math.round(h * dpr);
    if (cw !== this.canvas.width || ch !== this.canvas.height) {
      this.canvas.width = cw;
      this.canvas.height = ch;
      this.drawn = "";
    }
    const set = w <= h ? "p" : "d"; // same test as the phone layout in welcome.css
    if (set === this.set && this.reels.length) return;
    this.dispose();
    this.set = set;
    const reel = (c: Clip): Reel => {
      const n = set === "p" && !c.keys ? c.n / 2 : c.n;
      return { ...c, n, blobs: Array(n).fill(undefined), frames: new Map(), asked: 0, busy: new Set(), last: 0 };
    };
    this.reels = CLIPS.map(reel);
    this.leaves = reel(LEAVES);
  }

  /** Resolves when the opening flower can start. */
  async ready() {
    const hero = this.reels[0];
    await Promise.all([0, 1, 2, 3].map((i) => this.fetch(hero, i)));
    await this.decode(hero, 0);
    if (!hero.frames.size) throw new Error("landing frames missing");
  }

  private async fetch(r: Reel, i: number) {
    if (r.blobs[i]) return;
    const res = await fetch(`/landing/${this.set}/${r.name}/${String(i).padStart(3, "0")}.webp`);
    if (res.ok) r.blobs[i] = await res.blob();
  }

  /** Every fourth frame first, so a fast scroll always has something close to show. */
  private async load(r: Reel, stage: number) {
    r.asked = stage;
    const order = [0, 2, 1, 3].flatMap((o) => r.blobs.map((_, i) => i).filter((i) => i % 4 === o));
    if (r === this.reels[0]) order.sort((a, b) => a - b); // the opening plays in order
    if (stage === 1) order.length = Math.round(r.n * 0.7); // the rest of the flower waits for the first scroll
    const next = async () => {
      for (let i = order.shift(); i !== undefined; i = order.shift()) await this.fetch(r, i).catch(() => {});
    };
    await Promise.all(Array.from({ length: 6 }, next));
  }

  private async decode(r: Reel, i: number) {
    const blob = r.blobs[i];
    if (!blob || r.frames.has(i) || r.busy.has(i)) return;
    r.busy.add(i);
    const bmp = await createImageBitmap(blob).catch(() => null);
    r.busy.delete(i);
    if (bmp && (this.reels.includes(r) || r === this.leaves)) r.frames.set(i, bmp);
    else bmp?.close();
  }

  // decoded frames are large, so only the ones around the playhead stay in memory
  private window(r: Reel, at: number, reach: number) {
    r.frames.forEach((b, i) => {
      if (Math.abs(i - at) > reach + 4 && r.frames.size > 1) {
        b.close();
        r.frames.delete(i);
      }
    });
    for (let k = 0; k <= reach && r.busy.size < 4; k++) {
      this.decode(r, at + k);
      this.decode(r, at - k);
    }
  }

  /** `dx` slides the picture sideways by part of the screen; `soft` feathers its left edge by as much. */
  private paint(r: Reel, at: number, alpha: number, dx = 0, soft = 0) {
    let best = -1;
    r.frames.forEach((_, i) => {
      if (best < 0 || Math.abs(i - at) < Math.abs(best - at)) best = i;
    });
    const lo = Math.floor(at);
    const next = r.frames.get(lo + 1);
    // the travelling camera carries its own motion blur; blending its frames would double the objects
    const mix = next && !r.keys && r.frames.has(lo) ? at - lo : 0;
    if (mix) best = lo;
    const bmp = r.frames.get(best);
    if (!bmp || alpha <= 0) return "";
    const { width: w, height: h } = this.canvas;
    const fit = Math.max(w / bmp.width, h / bmp.height);
    const top = r.top?.includes(this.set);
    // a tiny phone on its side needs a bigger picture, or there is no room for words above the table
    const s = top ? Math.max(fit, (480 * h) / this.canvas.clientHeight / bmp.height) : fit;
    // when the picture is cropped, crop the empty side where the words sit; when enlarged, keep it
    const x = (w - bmp.width * s) * (r.right === undefined || this.set === "p" ? 0.5 : r.right === (s === fit) ? 1 : 0);
    // where the words sit at the top (p: phone pictures, d: wide ones), a short screen crops the bottom
    const y = (h - bmp.height * s) * (top ? 0 : 0.5);
    const off = Math.round(dx * w);
    const slice = (b: ImageBitmap, from: number, to: number, a: number) => {
      // Safari draws nothing at all when the crop reaches a hair past the bitmap
      const l = Math.max(0, (from - x) / s);
      const wide = Math.min(b.width - 0.01, (to - x) / s) - l;
      if (wide <= 0) return;
      this.ctx.globalAlpha = a;
      this.ctx.drawImage(b, l, 0, wide, b.height, x + l * s + off, y, wide * s, b.height * s);
    };
    const put = (b: ImageBitmap, a: number) => {
      const edge = Math.round(soft * w);
      const n = edge ? 32 : 0;
      for (let i = 0; i < n; i++) slice(b, Math.round((edge * i) / n), Math.round((edge * (i + 1)) / n), a * ease((i + 0.5) / n));
      slice(b, edge, w, a);
    };
    return { key: `${r.name}${best}+${mix.toFixed(2)}@${alpha.toFixed(2)}>${off}`, draw: () => {
      put(bmp, alpha);
      if (mix) put(next!, alpha * mix);
    } };
  }

  /** `k` 0..1 across the sweep. The bank moves rigidly, so two frames side by side fill the gaps between frames. */
  private sweep(k: number, flip: boolean) {
    const at = k * (LEAVES.n - 1);
    const a = Math.min(LEAVES.n - 2, Math.floor(at));
    const [one, two] = [this.leaves.frames.get(a), this.leaves.frames.get(a + 1)];
    if (!one || !two) return;
    const { width: w, height: h } = this.canvas;
    return { key: `leaves${at.toFixed(3)}${flip}`, draw: () => {
      const s = Math.max(w / one.width, h / one.height);
      const [pw, ph] = [one.width * s, one.height * s];
      const step = STEP[this.set] * pw;
      const move = (at - a) * step;
      this.ctx.save();
      this.ctx.globalAlpha = 1;
      if (flip) {
        this.ctx.translate(w, 0);
        this.ctx.scale(-1, 1);
      }
      this.ctx.translate((w - pw) / 2, (h - ph) / 2);
      this.ctx.drawImage(one, -move, 0, pw, ph);
      const cut = Math.round(pw - move);
      const from = (cut - step + move) / s;
      if (cut < pw) this.ctx.drawImage(two, from, 0, one.width - from - 0.01, one.height, cut, 0, (one.width - from) * s, ph); // same Safari rule
      this.ctx.restore();
    } };
  }

  /** intro runs 0..1 once on load while the flower opens. */
  frame(T: number, intro: number) {
    const layers: { key: string; draw: () => void }[] = [];
    if (T > 0.02 && !this.leaves.asked) this.load(this.leaves, 2);
    if (this.leaves.frames.size < LEAVES.n) this.window(this.leaves, 0, LEAVES.n);
    let over: { key: string; draw: () => void } | undefined;
    this.reels.forEach((r, k) => {
      const stage = T > 0.02 ? 2 : k === 0 ? 1 : 0;
      if (r.asked < stage && r.from - T < LEAD && T - r.to < LEAD) this.load(r, stage);
      const out = this.reels[k + 1]?.cut;
      const start = r.from - (r.cut?.before ?? 0);
      const live = T >= start && T < r.to + (out?.after ?? 0);
      if (!live && (T < r.from - 0.12 || T > r.to + 0.12)) {
        r.frames.forEach((b) => b.close());
        r.frames.clear();
        return;
      }
      const p = clamp((T - r.from) / (r.to - r.from));
      const open = Math.round((OPENED / 71) * (r.n - 1));
      const at = k === 0 ? (p > 0 ? open + p * (r.n - 1 - open) : intro * open) : r.keys ? along(r.keys, T) : p * (r.n - 1);
      const near = Math.round(at);
      this.window(r, near, live ? AHEAD : 2);
      // blend neighbouring frames while moving, settle on one sharp frame at rest
      const moving = clamp(Math.abs(at - r.last) * 20);
      r.last = at;
      if (!live) return;
      // 0..1 through the cut on either side of this clip
      const arrive = r.cut ? through(r.from, r.cut, T) : 1;
      const leave = out ? through(r.to, out, T) : 0;
      let dx = 0;
      let soft = 0;
      if (arrive < 1 && r.cut!.how === "pan") {
        const e = ease(arrive);
        dx = 1 - e;
        soft = Math.min(e, dx * 4) * OVERLAP;
      } else if (leave > 0 && out!.how === "pan") dx = -ease(leave) * (1 - OVERLAP);
      if (arrive < 1 && r.cut!.how === "leaves") {
        over = this.sweep(arrive, !!r.cut!.flip);
        if (arrive < 0.5) return;
      } else if (leave >= 0.5 && out!.how === "leaves") return;
      // the last clip dissolves to paper
      const last = k === this.reels.length - 1 ? 1 - ease((T - r.to + 0.06) / 0.06) : 1;
      const layer = this.paint(r, near + (at - near) * moving, last, dx, soft);
      if (layer) layers.push(layer);
    });
    if (over) layers.push(over);
    const key = layers.map((l) => l.key).join("|");
    if (key === this.drawn) return;
    this.drawn = key;
    this.ctx.globalAlpha = 1;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    layers.forEach((l) => l.draw());
  }

  dispose() {
    [...this.reels, ...(this.leaves ? [this.leaves] : [])].forEach((r) => r.frames.forEach((b) => b.close()));
    this.reels = [];
  }
}
