import * as THREE from "three";

// Loose petals drifting over the scenes and behind the words. Each is a rendered lily petal
// tumbling through a 6x4 sheet of frames; they part around text instead of crossing it.
const CLEAR = 32; // px kept free around words
type Box = { left: number; right: number; top: number; bottom: number };

export class Petals {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera();
  private petals: { mesh: THREE.Mesh; map: THREE.Texture; x: number; y: number; size: number; fall: number; sway: number; turn: number; seed: number; show: number }[] = [];
  private w = 1;
  private h = 1;
  private wind = 0;

  constructor(canvas: HTMLCanvasElement, sheet: THREE.Texture, count: number) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: "low-power" });
    this.camera.position.z = 10;
    sheet.colorSpace = THREE.SRGBColorSpace;
    const quad = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < count; i++) {
      const r = (k: number) => (Math.sin((i + 1) * 91.7 + k * 47.3) * 43758.5) % 1;
      const f = (k: number) => Math.abs(r(k));
      const map = sheet.clone();
      map.repeat.set(1 / 6, 1 / 4);
      const mesh = new THREE.Mesh(quad, new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false }));
      this.scene.add(mesh);
      this.petals.push({ mesh, map, x: f(1), y: f(2), size: 34 + f(3) * 38, fall: 14 + f(4) * 16, sway: 18 + f(5) * 30, turn: 1.6 + f(6) * 2, seed: f(7) * 40, show: 0 });
    }
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    Object.assign(this.camera, { left: 0, right: w, top: 0, bottom: -h });
    this.camera.updateProjectionMatrix();
  }

  /** `words` are the boxes of text now on screen; `scroll` is this frame's scroll in px. */
  frame(t: number, dt: number, scroll: number, words: Box[]) {
    this.wind += (scroll - this.wind) * 0.1;
    this.petals.forEach((p) => {
      p.y += (p.fall * dt - this.wind * 0.25) / this.h;
      if (p.y > 1.1) p.y -= 1.2;
      if (p.y < -0.1) p.y += 1.2;
      const x = p.x * this.w + Math.sin(t * 0.5 + p.seed) * p.sway;
      const y = p.y * this.h;
      // a petal that would come near the words is gone before it arrives
      const need = CLEAR + p.size * 0.6;
      const gap = words.reduce((g, b) => Math.min(g, Math.hypot(Math.max(b.left - x, x - b.right, 0), Math.max(b.top - y, y - b.bottom, 0))), 1e4);
      const target = gap < need + 24 ? 0 : 1;
      p.show += (target - p.show) * Math.min(1, dt * 9);
      if (gap < need) p.show = 0;
      const f = Math.floor((t * p.turn + p.seed) * 4) % 24;
      p.map.offset.set((f % 6) / 6, 1 - (Math.floor(f / 6) + 1) / 4);
      p.mesh.position.set(x, -y, 0);
      p.mesh.scale.setScalar(p.size);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = p.show * 0.95;
      p.mesh.visible = p.show > 0.01;
    });
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.renderer.dispose();
  }
}
