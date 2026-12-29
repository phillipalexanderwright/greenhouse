// The rendered scenes, scrubbed by scroll. Frames live in /public/landing/{d,p}/{clip}/000.webp;
// the Blender sources are kept outside the app in look-test/blender.

// `T` is section index + progress (0 hero, 1 nature, 2 box, 3 garden, 4 rsvp).
// Each clip owns [from, to]; neighbours dissolve across the boundary. Gift clips must match
// GIFT_START / GIFT_STEP in app/welcome/page.tsx.
const G = (i: number) => 2.27 + i * 0.096;
type Clip = { name: string; n: number; from: number; to: number; right?: boolean; top?: "p" | "d" | "pd" };
const CLIPS: Clip[] = [
  { name: "hero", n: 72, from: 0, to: 0.8 },
  { name: "nature", n: 36, from: 0.8, to: 1.33, top: "p" },
  { name: "plants", n: 28, from: 1.33, to: 1.585, right: true },
  { name: "spaces", n: 28, from: 1.585, to: 1.79, right: false },
  { name: "people", n: 28, from: 1.79, to: 1.985, right: true, top: "d" },
  { name: "boxopen", n: 48, from: 1.985, to: G(0) },
  { name: "postcards", n: 22, from: G(0), to: G(1), right: true },
  { name: "dried", n: 22, from: G(1), to: G(2), right: false },
  { name: "poem", n: 22, from: G(2), to: G(3), right: true },
  { name: "song", n: 22, from: G(3), to: G(4), right: false },
  { name: "flash", n: 22, from: G(4), to: G(5), right: true },
  { name: "prompts", n: 22, from: G(5), to: G(6), right: false },
  { name: "gift", n: 24, from: G(6), to: 3 },
  { name: "garden", n: 36, from: 3, to: 3.31, top: "pd" },
  { name: "seat", n: 28, from: 3.31, to: 3.6, right: true, top: "d" },
  { name: "clay", n: 28, from: 3.6, to: 3.94, right: false, top: "d" },
];
// hero frames before this one are the flower opening, played once on load
const OPENED = 43;
const FADE = 0.02;
const AHEAD = 14;
const LEAD = 0.7;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));

type Reel = Clip & { blobs: (Blob | undefined)[]; frames: Map<number, ImageBitmap>; asked: number; busy: Set<number>; last: number };

export class Film {
  private ctx: CanvasRenderingContext2D;
  private set: "d" | "p" = "d";
  private reels: Reel[] = [];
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
    this.reels = CLIPS.map((c) => {
      const n = set === "p" ? c.n / 2 : c.n;
      return { ...c, n, blobs: Array(n).fill(undefined), frames: new Map(), asked: 0, busy: new Set(), last: 0 };
    });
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
    if (bmp && this.reels.includes(r)) r.frames.set(i, bmp);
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

  private paint(r: Reel, at: number, alpha: number) {
    let best = -1;
    r.frames.forEach((_, i) => {
      if (best < 0 || Math.abs(i - at) < Math.abs(best - at)) best = i;
    });
    const lo = Math.floor(at);
    const next = r.frames.get(lo + 1);
    const mix = next && r.frames.has(lo) ? at - lo : 0;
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
    const put = (b: ImageBitmap, a: number) => {
      this.ctx.globalAlpha = a;
      this.ctx.drawImage(b, x, y, b.width * s, b.height * s);
    };
    return { key: `${r.name}${best}+${mix.toFixed(2)}@${alpha.toFixed(2)}`, draw: () => {
      put(bmp, alpha);
      if (mix) put(next!, alpha * mix);
    } };
  }

  /** intro runs 0..1 once on load while the flower opens. */
  frame(T: number, intro: number) {
    const layers: { key: string; draw: () => void }[] = [];
    this.reels.forEach((r, k) => {
      const stage = T > 0.02 ? 2 : k === 0 ? 1 : 0;
      if (r.asked < stage && r.from - T < LEAD && T - r.to < LEAD) this.load(r, stage);
      const live = T > r.from - FADE && T < r.to + FADE;
      if (!live && (T < r.from - 0.12 || T > r.to + 0.12)) {
        r.frames.forEach((b) => b.close());
        r.frames.clear();
        return;
      }
      const p = clamp((T - r.from) / (r.to - r.from));
      const open = Math.round((OPENED / 71) * (r.n - 1));
      const at = k === 0 ? (p > 0 ? open + p * (r.n - 1 - open) : intro * open) : p * (r.n - 1);
      const near = Math.round(at);
      this.window(r, near, live ? AHEAD : 2);
      // blend neighbouring frames while moving, settle on one sharp frame at rest
      const moving = clamp(Math.abs(at - r.last) * 20);
      r.last = at;
      if (!live) return;
      // the arriving clip dissolves in over the one before; the last one dissolves to paper
      const alpha = k === 0 ? 1 : ease((T - r.from + FADE) / (2 * FADE));
      const last = k === this.reels.length - 1 ? 1 - ease((T - r.to + 0.06) / 0.06) : 1;
      const layer = this.paint(r, near + (at - near) * moving, alpha * last);
      if (layer) layers.push(layer);
    });
    const key = layers.map((l) => l.key).join("|");
    if (key === this.drawn) return;
    this.drawn = key;
    this.ctx.globalAlpha = 1;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    layers.forEach((l) => l.draw());
  }

  dispose() {
    this.reels.forEach((r) => r.frames.forEach((b) => b.close()));
    this.reels = [];
  }
}
