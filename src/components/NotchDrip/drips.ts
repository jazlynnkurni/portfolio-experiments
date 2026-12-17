// Five drips from the Cosmos references, as pure shape and motion code.
// A frame is what the shader draws: the drop, up to three thread segments
// (y1, r1, y2, r2 along the notch's centre line) and an optional satellite.
// Each drip says how the drop hangs while you hold (hang), where the thread
// pinches, and how the break and fall behave. The engine below is shared.

export type Geo = { H: number; cyF: number; R: number };
export type Seg = [number, number, number, number];
export type Frame = { cy: number; rx: number; ry: number; segs: Seg[]; sat: [number, number] | null; k: number };

type Hang = {
  cy: number;
  rx: number;
  ry: number;
  rRoot: number;
  /** pinch as a fraction from root to drop top, or a fixed px below the root */
  tP?: number;
  pxP?: number;
  rP: number;
  rTip: number;
};

export type Drip = {
  n: number;
  name: string;
  idea: string;
  ref: string;
  holdMs: number;
  k: number;
  gloss: number;
  hang: (k: number, g: Geo) => Hang;
  fall: { K: number; z: number; stretch: number; vy0: number };
  stub: { K: number; z: number };
  tailMs: number;
  sat: boolean;
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const outQuad = (k: number) => 1 - (1 - k) * (1 - k);
const inOut = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
const sample = (a: number, b: number, u: number) => 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3;
/** her ease-out, cubic-bezier(0.2, 0.8, 0.1, 1) */
export const ease = (t: number) => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  let lo = 0;
  let hi = 1;
  let u = t;
  for (let i = 0; i < 22; i++) {
    u = (lo + hi) / 2;
    if (sample(0.2, 0.1, u) < t) lo = u;
    else hi = u;
  }
  return sample(0.8, 1, u);
};

const grows = (k: number, g: Geo): Hang => {
  const r = lerp(0, g.R * 0.62, k);
  return {
    cy: lerp(g.H * 0.5, g.H + (g.cyF - g.H) * 0.5, outQuad(k)),
    rx: r,
    ry: r * (1 + 0.04 * k),
    rRoot: 32,
    tP: 0.55,
    rP: lerp(30, 8, k ** 1.6),
    rTip: r * 0.55,
  };
};

export const DRIPS: Drip[] = [
  {
    n: 1,
    name: "Syrup",
    idea: "Slow and stretchy. The drop sinks on a long thread that thins to a hair, then snaps near the notch and the tail oozes back into the drop.",
    ref: "https://www.cosmos.so/e/1997428737",
    holdMs: 1300,
    k: 14,
    gloss: 0,
    hang: (k, g) => {
      const r = lerp(0, g.R * 0.42, Math.sqrt(k));
      return {
        cy: lerp(g.H * 0.5, g.H + (g.cyF - g.H) * 0.72, inOut(k)),
        rx: r * (1 - 0.1 * k),
        ry: r * (1 + 0.28 * k),
        rRoot: lerp(16, 11, k),
        tP: 0.22,
        rP: lerp(9, 1.2, k ** 0.7),
        rTip: lerp(9, 3, k),
      };
    },
    fall: { K: 70, z: 0.85, stretch: 0.06, vy0: 0 },
    stub: { K: 90, z: 0.9 },
    tailMs: 450,
    sat: false,
  },
  {
    n: 2,
    name: "Water",
    idea: "Quick. A bead swells under the notch, necks and snaps, a tiny satellite drop follows it down, and the stub bounces back up.",
    ref: "https://www.cosmos.so/e/1587469202",
    holdMs: 520,
    k: 16,
    gloss: 0,
    hang: (k, g) => {
      const r = lerp(0, g.R * 0.4, k ** 0.7);
      return {
        cy: lerp(g.H * 0.5, g.H + (g.cyF - g.H) * 0.26, k ** 1.3),
        rx: r,
        ry: r * (1 + 0.08 * k),
        rRoot: 18,
        tP: 0.8,
        rP: lerp(14, 2.2, k * k),
        rTip: r * 0.4,
      };
    },
    fall: { K: 150, z: 0.42, stretch: 0.14, vy0: 200 },
    stub: { K: 520, z: 0.3 },
    tailMs: 140,
    sat: true,
  },
  {
    n: 3,
    name: "Notch grows",
    idea: "No drip. The notch itself swells down as one smooth shape, the lens buds off its bottom like the island splitting in two.",
    ref: "https://www.cosmos.so/e/543564820",
    holdMs: 700,
    k: 34,
    gloss: 0,
    hang: grows,
    fall: { K: 120, z: 0.72, stretch: 0.05, vy0: 0 },
    stub: { K: 260, z: 0.6 },
    tailMs: 220,
    sat: false,
  },
  {
    n: 4,
    name: "Bead on a thread",
    idea: "The drop lowers on a hairline, like a spider, almost all the way. Then the thread lets go, reels into the bead, and the bead bobs.",
    ref: "https://www.cosmos.so/e/1678834401",
    holdMs: 1100,
    k: 8,
    gloss: 0,
    hang: (k, g) => {
      const r = lerp(0, g.R * 0.66, k ** 0.6);
      return {
        cy: lerp(g.H * 0.5, g.H + (g.cyF - g.H) * 0.9, inOut(k)),
        rx: r,
        ry: r * (1 + 0.05 * k),
        rRoot: 7,
        pxP: 10,
        rP: 1.3,
        rTip: 1.3,
      };
    },
    fall: { K: 170, z: 0.4, stretch: 0.06, vy0: 260 },
    stub: { K: 300, z: 0.25 },
    tailMs: 260,
    sat: false,
  },
  {
    n: 5,
    name: "Glossy",
    idea: "Notch grows, in glossy black liquid: a soft highlight and rim ride the shape as it stretches. It grows slowly, pinches fast and lands with one soft settle. The notch itself stays matte.",
    ref: "https://www.cosmos.so/e/949503570",
    // her tuning: a slower grow, a quick clean pinch, one settle and no double bounce
    holdMs: 1000,
    k: 34,
    gloss: 1,
    hang: grows,
    fall: { K: 110, z: 0.84, stretch: 0.04, vy0: 0 },
    stub: { K: 520, z: 0.8 },
    tailMs: 130,
    sat: false,
  },
];

type Parts = { h: Hang; y0: number; top: number; yP: number; rRoot: number };

function parts(d: Drip, k: number, g: Geo): Parts {
  const h = d.hang(k, g);
  const y0 = g.H - h.rRoot;
  const top = h.cy - h.ry * 0.85;
  // the root swells in as the drop clears the notch, so rest is the bare pill
  const rRoot = h.rRoot * clamp01((top - g.H) / 40 + 0.4) * clamp01(k * 6);
  const yP = h.pxP !== undefined ? g.H + h.pxP : lerp(y0, top, h.tP ?? 0.5);
  return { h, y0, top, yP, rRoot };
}

/** the drop hanging from the notch, k from 0 (rest) to 1 (about to break) */
export function hangFrame(d: Drip, k: number, g: Geo): Frame {
  const { h, y0, top, yP, rRoot } = parts(d, k, g);
  const segs: Seg[] = top - g.H > 2 ? [[y0, rRoot, yP, h.rP], [yP, h.rP, top, h.rTip]] : [];
  return { cy: h.cy, rx: h.rx, ry: h.ry, segs, sat: null, k: d.k * clamp01(k * 5) };
}

/** going back up into the notch, p from 1 (lens) to 0 (bare pill) */
export function closeFrame(d: Drip, p: number, g: Geo): Frame {
  const r = lerp(0, g.R, p ** 1.1);
  return { cy: lerp(g.H * 0.5, g.cyF, outQuad(p)), rx: r, ry: r, segs: [], sat: null, k: d.k * clamp01(p * 5) };
}

export type Fall = {
  t: number;
  y: number;
  vy: number;
  r: number;
  vr: number;
  y0: number;
  rRoot: number;
  L: number;
  vL: number;
  L0: number;
  rP: number;
  tailO: number;
  rTip: number;
  sat: { y: number; vy: number; r: number } | null;
};

export function startFall(d: Drip, g: Geo): Fall {
  const { h, y0, top, yP, rRoot } = parts(d, 1, g);
  return {
    t: 0,
    y: h.cy,
    vy: d.fall.vy0,
    r: (h.rx + h.ry) / 2,
    vr: 0,
    y0,
    rRoot,
    L: yP - y0,
    vL: 0,
    L0: Math.max(1, yP - y0),
    rP: h.rP,
    tailO: top - yP,
    rTip: h.rTip,
    sat: d.sat ? { y: yP, vy: 0, r: Math.max(3.5, h.rP * 1.8) } : null,
  };
}

/** one step of the fall; settled once drop, stub and tail are all at rest */
export function stepFall(f: Fall, d: Drip, g: Geo, dt: number): { frame: Frame; settled: boolean } {
  f.t += dt;
  const { K, z, stretch } = d.fall;
  const C = 2 * z * Math.sqrt(K);
  f.vy += (K * (g.cyF - f.y) - C * f.vy) * dt;
  f.y += f.vy * dt;
  f.vr += (K * 1.3 * (g.R - f.r) - C * 1.1 * f.vr) * dt;
  f.r += f.vr * dt;
  const st = Math.max(-stretch, Math.min(stretch, f.vy / 2600));
  const rx = f.r * (1 - st * 0.5);
  const ry = f.r * (1 + st);

  // the stub above the break springs back up into the notch
  const sK = d.stub.K;
  const sC = 2 * d.stub.z * Math.sqrt(sK);
  f.vL += (-sK * f.L - sC * f.vL) * dt;
  f.L += f.vL * dt;
  const segs: Seg[] = [];
  const Lp = Math.max(0, f.L);
  const grow = clamp01(Lp / (0.3 * f.L0));
  // its tip keeps a round end as it shortens, never a point
  const rStub = f.rRoot * grow;
  if (Lp > 0.3) segs.push([f.y0, rStub, f.y0 + Lp, Math.min(rStub, Math.max(f.rP, rStub * 0.35))]);

  // the tail below the break is drawn into the drop
  const e = ease(f.t / (d.tailMs / 1000));
  const top = f.y - ry * 0.85;
  // the tail end fattens as it is sucked in, so it reads as a bead, not a cone
  if (e < 1) segs.push([top - f.tailO * (1 - e), lerp(f.rP, f.rTip * 0.6, e), top, f.rTip * (1 - 0.3 * e)]);

  let sat: [number, number] | null = null;
  // the satellite chases the drop down a beat behind and merges into its top
  if (f.sat) {
    const aim = f.y - ry * 0.9;
    f.sat.vy += (260 * (aim - f.sat.y) - 2 * 0.9 * Math.sqrt(260) * f.sat.vy) * dt;
    f.sat.y += f.sat.vy * dt;
    if (f.sat.y > aim - f.sat.r) f.sat = null;
    else sat = [f.sat.y, f.sat.r];
  }

  const settled =
    Math.abs(g.cyF - f.y) < 0.5 &&
    Math.abs(f.vy) < 12 &&
    Math.abs(g.R - f.r) < 0.5 &&
    Math.abs(f.vr) < 12 &&
    e >= 1 &&
    Math.abs(f.L) < 0.5 &&
    Math.abs(f.vL) < 10 &&
    !f.sat;
  return { frame: { cy: f.y, rx, ry, segs, sat, k: d.k }, settled };
}
