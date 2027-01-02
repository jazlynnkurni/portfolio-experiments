// Turns a stitching plan into ribbons of thread. A "ply" is one pass of the
// needle: a handful of fine strands wound round each other, dipping into the
// cloth at both ends. Everything in the figures is made of plies.

export type Pt = [number, number];
export type RGB = [number, number, number];

export type Patch = {
  kind: "tweed" | "blue" | "skin" | "print" | "sheer" | "bleached";
  outline: Pt[];
  pitch: Pt;
  tilt: number; // degrees
  phase?: Pt;
  z: number;
  seed: number;
  joint?: number;
  layer?: number; // higher layers always cover lower ones
  woven?: [number, number, number, number]; // seconds: warp from, to, weft from, to
};

// one spot of a printed cloth; the first in the list is the ground colour
export type Blot = { at: Pt; size: Pt; turn?: number; color: string };

export type Linen = {
  pitch: Pt;
  weave: [number, number, number, number]; // column major, cloth units to thread space
  tint: RGB;
  hole: number;
  taper: number; // how much a float narrows at its ends, 1 for none
  thread: [number, number, number, number]; // warp width, weft width, slant, age stains
  valley: RGB; // x, width, depth of the dip in the cloth
  pool: number; // how much dark gathers beside the figure
  relief?: number; // how tall things look to the light, 1 for true height, less for flatter
  seed: number;
  loose?: number; // how far the threads wander, 1 for hand woven, less for an even cloth
  ground?: string; // its average colour, shown until the cloth is drawn
};

export type Joint = {
  at: Pt; // the pivot
  soft: number; // distance over which the bend eases in
  parent?: number;
};

export type PlyOptions = {
  width: number; // of the whole ply
  strands: number;
  strand: number; // width of one strand
  z: number;
  lift: number; // how high the middle stands above the ends
  twist?: number; // turns along the length
  colors: string[];
  ramp?: (k: number) => string[]; // colours by position along the length
  gloss?: number;
  ends?: number; // 0 blunt, 1 tapers to the needle hole
  wobble?: number;
  round?: number; // ply roundness
  solid?: boolean; // one colour per ply, so it reads as a single fat thread
  segments?: number; // short stitches need fewer
  shed?: boolean; // false for no loose hairs
  ragged?: number; // how unevenly the strands start and stop
};

export type SatinOptions = Omit<PlyOptions, "width"> & {
  from: Pt[];
  to: Pt[];
  plies: number;
  layers?: number;
  bend?: number;
  dome?: number;
  jitter?: number;
  overlap?: number;
};

export type Figure = {
  center: Pt;
  height: number; // cloth units that fit the frame top to bottom
  minWidth: number;
  linen?: Linen;
  print?: Blot[];
  patches: Patch[];
  joints?: Joint[]; // numbered from 1; 0 is sewn down
  poses?: number[][]; // degrees per joint, one entry per stop-motion frame
  sewing?: number; // seconds it takes to sew; a press unpicks it and sews it again
  hit?: [number, number, number, number]; // where she can be touched
  stitch: (s: Stitcher) => void;
};

export const FLOATS = 20;
const SEGMENTS = 18;

export const linear = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.pow(v / 255, 2.2)) as RGB;
};

function along(rail: Pt[], t: number): Pt {
  if (rail.length === 1) return rail[0];
  const lens = rail.slice(1).map((p, i) => Math.hypot(p[0] - rail[i][0], p[1] - rail[i][1]));
  let d = Math.min(Math.max(t, 0), 1) * lens.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i] || i === lens.length - 1) {
      const k = lens[i] ? Math.min(d / lens[i], 1) : 0;
      return [rail[i][0] + (rail[i + 1][0] - rail[i][0]) * k, rail[i][1] + (rail[i + 1][1] - rail[i][1]) * k];
    }
    d -= lens[i];
  }
  return rail[rail.length - 1];
}

// smooth curve through the given points
export function curve(pts: Pt[], t: number): Pt {
  const n = pts.length - 1;
  const x = Math.min(Math.max(t, 0), 1) * n;
  const i = Math.min(Math.floor(x), n - 1);
  const f = x - i;
  const p = (k: number) => pts[Math.min(Math.max(k, 0), n)];
  const c = (a: number) => {
    const [p0, p1, p2, p3] = [p(i - 1)[a], p(i)[a], p(i + 1)[a], p(i + 2)[a]];
    return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
  };
  return [c(0), c(1)];
}

export class Stitcher {
  private out: number[] = [];
  private state: number;
  layer = 0; // everything sewn from now on covers any lower layer
  joint = 0; // everything sewn from now on moves with this joint
  over = false; // everything sewn from now on covers earlier stitches
  private plies: number[] = []; // where each ply starts in the data
  base = 0; // everything sewn from now on sits this much higher

  constructor(seed = 7) {
    this.state = seed;
  }

  rand = () => {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  spread = (a: number) => (this.rand() * 2 - 1) * a;

  data() {
    return new Float32Array(this.out);
  }

  private ribbon(
    pts: { x: number; y: number; z: number; w: number; roll: number; rgb: RGB }[],
    gloss: number,
    alpha: number,
  ) {
    const seed = this.rand();
    let len = 0;
    const rows = pts.map((p, i) => {
      const a = pts[Math.max(i - 1, 0)];
      const b = pts[Math.min(i + 1, pts.length - 1)];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l = Math.hypot(dx, dy) || 1e-4;
      if (i) len += Math.hypot(p.x - a.x, p.y - a.y);
      const tx = dx / l;
      const ty = dy / l;
      const slope = Math.max(Math.min((b.z - a.z) / l, 1.4), -1.4);
      return [-1, 1].map((s) => [
        p.x - ty * p.w * s, p.y + tx * p.w * s, p.z,
        tx, ty, slope, s,
        p.w, len, seed, p.roll,
        ...p.rgb, gloss, alpha, this.joint, this.layer,
        pts.length > 1 ? i / (pts.length - 1) : 0, this.over ? 1 : 0,
      ]);
    });
    for (let i = 0; i < rows.length - 1; i++) {
      const [a, b] = rows[i];
      const [c, d] = rows[i + 1];
      this.out.push(...a, ...b, ...c, ...c, ...b, ...d);
    }
  }

  // Sews what `work` lays down between two moments, one ply after another in the
  // order given, each thread drawn through quickly and then pulled snug.
  during(from: number, to: number, work: () => void, order: (i: number, n: number) => number = (i) => i) {
    const first = this.plies.length;
    work();
    const starts = [...this.plies.slice(first), this.out.length];
    const n = starts.length - 1;
    const each = (to - from) / Math.max(n, 1);
    const pull = Math.min(Math.max(each * 1.5, 0.16), to - from);
    for (let i = 0; i < n; i++) {
      const at = from + (n > 1 ? (order(i, n) / (n - 1)) * (to - from - pull) : 0);
      for (let k = starts[i] + FLOATS - 2; k < starts[i + 1]; k += FLOATS) {
        this.out[k] = at + pull * (1 - Math.sqrt(1 - this.out[k]));
      }
    }
  }

  ply(path: Pt[], o: PlyOptions) {
    this.plies.push(this.out.length);
    const { width, lift, twist = 0.6, gloss = 0.6, ends = 0.6, wobble = 0.35, round = 1, ragged = 0.07, segments = SEGMENTS, shed = true } = o;
    const z = o.z + this.base;
    const strands = Math.round(o.strands * 1.8);
    const strand = o.strand * 0.74;
    const phase = this.rand() * Math.PI * 2;
    const tone = o.solid ? this.rand() : -1;
    for (let m = 0; m < strands; m++) {
      const start = phase + (m / strands) * Math.PI * 2;
      const own = this.rand();
      const pick = o.solid ? tone : own;
      const shade = o.solid ? 0.9 + this.rand() * 0.2 : 0.82 + this.rand() * 0.36;
      const t0 = this.rand() * ragged;
      const t1 = 1 - this.rand() * ragged;
      const drift = this.spread(wobble * 2.4);
      const lean = this.spread(wobble * 2.2);
      const patch = [0, 1, 2, 3, 4].map(() => (o.solid ? 0.84 + this.rand() * 0.32 : 0.62 + this.rand() * 0.76));
      const sw = (strand / 2) * (0.8 + this.rand() * 0.45);
      const pts = [];
      for (let i = 0; i <= segments; i++) {
        const k = i / segments;
        const t = t0 + (t1 - t0) * k;
        const c = curve(path, t);
        const e = curve(path, Math.min(t + 0.02, 1));
        const b = curve(path, Math.max(t - 0.02, 0));
        const l = Math.hypot(e[0] - b[0], e[1] - b[1]) || 1e-4;
        const nx = -(e[1] - b[1]) / l;
        const ny = (e[0] - b[0]) / l;
        const arch = Math.pow(Math.max(Math.sin(Math.PI * k), 0), 0.42);
        const pinch = 1 - ends * (1 - Math.pow(arch, 0.8));
        const ang = start + twist * Math.PI * 2 * k;
        const q = Math.sin(ang);
        const off = (q * (width / 2 - sw) + drift * Math.sin(k * 5 + start) + lean * (k - 0.5) * 2) * pinch;
        const list = o.ramp ? o.ramp(k) : o.colors;
        const at = Math.min(k * 4, 3.999);
        const sheen = patch[Math.floor(at)] + (patch[Math.floor(at) + 1] - patch[Math.floor(at)]) * (at % 1);
        const rgb = linear(list[Math.floor(pick * list.length)]).map((v) => v * shade * sheen) as RGB;
        pts.push({
          x: c[0] + nx * off,
          y: c[1] + ny * off,
          z: z + lift * arch + Math.cos(ang) * width * 0.34 * round * pinch,
          w: sw * (0.55 + 0.45 * pinch),
          roll: q,
          rgb,
        });
      }
      this.ribbon(pts, gloss, 1);
    }
    // every ply sheds a few hairs
    if (!shed) return;
    for (let m = 0; m < Math.ceil(width / 2.6); m++) {
      const t = this.rand();
      const p = curve(path, t);
      const q = curve(path, Math.min(t + 0.05, 1));
      const list = o.ramp ? o.ramp(t) : o.colors;
      const rgb = linear(list[Math.floor(this.rand() * list.length)]);
      const heading = Math.atan2(q[1] - p[1], q[0] - p[0]) + this.spread(0.5);
      const turn = this.spread(0.9);
      const l = 5 + this.rand() * 9;
      const off = this.spread(width / 2);
      let x = p[0] - Math.sin(heading) * off;
      let y = p[1] + Math.cos(heading) * off;
      const hair = [];
      for (let k = 0; k <= 6; k++) {
        hair.push({ x, y, z: z + lift + width * 0.3 + 0.6, w: 0.26, roll: 0, rgb });
        x += (Math.cos(heading + (turn * k) / 6) * l) / 6;
        y += (Math.sin(heading + (turn * k) / 6) * l) / 6;
      }
      this.ribbon(hair, gloss * 0.6, 0.55);
    }
  }

  // stem stitch: short plies along a line, each starting halfway back beside the last
  stem(path: Pt[], length: number, o: PlyOptions & { closed?: boolean }) {
    const lens = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1]));
    const total = lens.reduce((a, b) => a + b, 0);
    const n = Math.max(Math.round((total / length) * 2), 2);
    for (let i = 0; i < (o.closed ? n : n - 1); i++) {
      const pts = [0, 0.5, 1].map((k) => {
        const t = (i + k * 2) / n;
        return along(path, o.closed ? t % 1 : t);
      });
      const [a, , b] = pts;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const side = o.width * 0.2;
      const shift = [side, 0, -side];
      this.ply(pts.map((p, k) => [p[0] - ((b[1] - a[1]) / l) * shift[k], p[1] + ((b[0] - a[0]) / l) * shift[k]]), o);
    }
  }

  // parallel plies laid from one edge of a shape to the other
  satin(o: SatinOptions) {
    const { from, to, plies, layers = 1, bend = 0, dome = 0, jitter = 1, overlap = 1.35 } = o;
    for (let layer = 0; layer < layers; layer++) {
      const order = Array.from({ length: plies }, (_, i) => i);
      for (const i of order) {
        const t = plies === 1 ? 0.5 : (i + 0.5 * (layer % 2)) / (plies - 1 + 0.5 * (layers > 1 ? 1 : 0));
        const a = along(from, t + this.spread(0.012));
        const b = along(to, t + this.spread(0.012));
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const l = Math.hypot(dx, dy) || 1;
        const j = () => this.spread(jitter);
        const s: Pt = [a[0] + j(), a[1] + j()];
        const f: Pt = [b[0] + j(), b[1] + j()];
        const n0 = along(from, t + 0.5 / plies);
        const n1 = along(from, t - 0.5 / plies);
        const m0 = along(to, t + 0.5 / plies);
        const m1 = along(to, t - 0.5 / plies);
        const gap = (Math.hypot(n0[0] - n1[0], n0[1] - n1[1]) + Math.hypot(m0[0] - m1[0], m0[1] - m1[1])) / 2;
        const bow = bend + this.spread(jitter * 0.5);
        const mid: Pt = [(s[0] + f[0]) / 2 - (dy / l) * bow, (s[1] + f[1]) / 2 + (dx / l) * bow];
        this.ply([s, mid, f], {
          ...o,
          width: Math.max(gap * overlap, o.strand * 1.6),
          z: o.z + layer * 1.1 + dome * Math.sqrt(Math.max(Math.sin(Math.PI * Math.min(Math.max(t, 0.02), 0.98)), 0)) + this.spread(0.4),
        });
      }
    }
  }

  // single stray filaments
  fuzz(area: Pt[], count: number, o: { length: number; z: number; colors: string[]; alpha?: number; width?: number }) {
    for (let i = 0; i < count; i++) {
      const p = along(area, this.rand());
      const a = this.rand() * Math.PI * 2;
      const l = o.length * (0.4 + this.rand() * 0.8);
      const turn = this.spread(1.8);
      const rgb = linear(o.colors[Math.floor(this.rand() * o.colors.length)]);
      let x = p[0] + this.spread(2);
      let y = p[1] + this.spread(2);
      const pts = [];
      for (let k = 0; k <= 8; k++) {
        const h = a + (turn * k) / 8;
        pts.push({ x, y, z: o.z + this.base + Math.sin((k / 8) * Math.PI) * 2, w: (o.width ?? 0.5) / 2, roll: 0, rgb });
        x += (Math.cos(h) * l) / 8;
        y += (Math.sin(h) * l) / 8;
      }
      this.ribbon(pts, 0.3, o.alpha ?? 0.6);
    }
  }
}
