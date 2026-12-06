"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { Plus_Jakarta_Sans } from "next/font/google";
import { BPM, FIGURES, blendPose, type Figure, type Part, type Pose } from "./rig";
import { BLEND_IN, BLEND_OUT, MOVES, STAGGER } from "./moves";
import DanceScale from "./DanceScale";
import styles from "./Boogie.module.css";

/*
  BOOGIE
  ------
  The first row of the AMi Vol.1 cover, dancing. Five airbrushed people, each
  a puppet of soft blobs (see rig.ts), on white, with the word BOOGIE beside
  them in Helvetica Neue Medium.

  The floor reflects, the way the boxing glass does: an upside-down copy about
  each dancer's own floor line, blurred and faint, fading as it goes down.

  The stretcher puts the reference picture behind the dancers. Drag its edges
  and corners to stretch it, drag inside to move it, and hold the pose to see
  the rest frame line up with the picture.

  Everything is drawn in reference pixels (the 736 x 736 cover) inside one
  world box that is scaled to fit the window.
*/

type Variant = "full" | "embed";
type BoogieProps = { variant?: Variant; className?: string };

type Box = { x: number; y: number; w: number; h: number };
type M = [number, number, number, number, number, number];

const REF_SRC = "/boogie/reference.jpg";
const REF_SIZE = 736;
/** the band of the cover that holds the first row */
const BAND = { y: 15, h: 180 };
const REF_DEFAULT: Box = { x: 0, y: BAND.y, w: REF_SIZE, h: BAND.h };
const STORE = "boogie-stretcher";

/* BOOGIE in Plus Jakarta Sans at its thinnest cut (200), loaded here so the
   sandbox's global font stays as it is */
const jakartaThin = Plus_Jakarta_Sans({ subsets: ["latin"], weight: "200", display: "swap" });
/** Plus Jakarta Sans cap height, as a share of the font size */
const CAP = 0.7;

/* the word starts one dancer gap after the last dancer (their edges sit about
   85px apart on the cover) and its capitals are centred on the dancers, head
   top to floor */
const DANCE_RIGHT = 680, DANCER_GAP = 85, DANCE_MID = (39 + 178) / 2;
const WIDE = { w: 1180, h: 320, text: { x: DANCE_RIGHT + DANCER_GAP, mid: DANCE_MID, size: 100, anchor: "start" as const } };
const NARROW = { w: 760, h: 490, text: { x: 380, mid: 380, size: 96, anchor: "middle" as const } };

/* reflection, after the boxing glass: faint, soft, fading away from the floor */
const REFLECT = { alpha: 0.16, blur: 3, fade: 120 };

/* ---------- 2D affine helpers (CSS matrix order: a b c d e f) ---------- */
const I: M = [1, 0, 0, 1, 0, 0];
function mul(A: M, B: M): M {
  return [
    A[0] * B[0] + A[2] * B[1],
    A[1] * B[0] + A[3] * B[1],
    A[0] * B[2] + A[2] * B[3],
    A[1] * B[2] + A[3] * B[3],
    A[0] * B[4] + A[2] * B[5] + A[4],
    A[1] * B[4] + A[3] * B[5] + A[5],
  ];
}
function about(px: number, py: number, deg: number, x = 0, y = 0): M {
  const t = (deg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  return [c, s, -s, c, px - (c * px - s * py) + x, py - (s * px + c * py) + y];
}
const apply = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const DEG = 180 / Math.PI;

/* ---------- static description of each element ---------- */
type El = { key: string; bone: number; suffix: string; style: CSSProperties; air: boolean; reach: [number, number, number] };

/* AIRBRUSH: the sprayed parts of a dancer (the brown trousers, the orange shoes)
   are painted together as one soft cloud and then dithered by one noise field,
   so they read as a single spray: solid where the paint is thick, thinning to
   loose dots at the edges, with darker flecks in the core. Never a tile per part. */
type AirRun = { start: number; end: number; region: { x: number; y: number; w: number; h: number } };

function airRunFor(fig: Figure, list: El[]): AirRun | null {
  const idx = list.map((e, i) => (e.air ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) return null;
  const start = idx[0], end = idx[idx.length - 1] + 1;
  if (idx.length !== end - start) throw new Error(`boogie: ${fig.id} sprayed parts must be listed together`);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = start; i < end; i++) {
    const [cx, cy, rad] = list[i].reach;
    x0 = Math.min(x0, cx - rad); y0 = Math.min(y0, cy - rad);
    x1 = Math.max(x1, cx + rad); y1 = Math.max(y1, cy + rad);
  }
  const pad = 16; /* room for the legs to swing inside the filter */
  return { start, end, region: { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad } };
}

function invert(m: M): M {
  const det = m[0] * m[3] - m[1] * m[2];
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
}

function shape(p: Part, grow: number) {
  if (p.k === "e") {
    const w = 2 * (p.rx + grow), h = 2 * (p.ry + grow);
    return { w, h, cx: p.cx, cy: p.cy, rot: p.rot ?? 0, radius: "50%" };
  }
  const len = Math.hypot(p.bx - p.ax, p.by - p.ay), r = p.r + grow;
  return {
    w: len + 2 * r,
    h: 2 * r,
    cx: (p.ax + p.bx) / 2,
    cy: (p.ay + p.by) / 2,
    rot: Math.atan2(p.by - p.ay, p.bx - p.ax) * DEG,
    radius: `${r}px`,
  };
}

function elementsFor(fig: Figure): El[] {
  const index = new Map(fig.bones.map((b, i) => [b.id, i]));
  const out: El[] = [];
  fig.parts.forEach((p, i) => {
    const bone = index.get(p.bone);
    if (bone === undefined) throw new Error(`boogie: ${fig.id} part ${i} hangs on missing bone ${p.bone}`);
    const layers: Array<{ grow: number; halo: boolean }> = p.spray ? [{ grow: p.spray, halo: true }, { grow: 0, halo: false }] : [{ grow: 0, halo: false }];
    for (const { grow, halo } of layers) {
      const s = shape(p, grow);
      const blur = halo ? p.blur + grow * 0.6 : p.blur;
      const style: CSSProperties = {
        width: s.w,
        height: s.h,
        borderRadius: s.radius,
        background: p.color,
        filter: `blur(${blur}px)`,
      };
      /* the overspray is thin paint: it only adds density for the dither to scatter */
      if (halo) style.opacity = 0.3;
      out.push({
        air: !!p.grain,
        reach: [s.cx, s.cy, Math.max(s.w, s.h) / 2 + 2 * blur],
        key: `${fig.id}-${i}${halo ? "h" : ""}`,
        bone,
        suffix: `translate(${s.cx}px,${s.cy}px) rotate(${s.rot}deg) translate(${-s.w / 2}px,${-s.h / 2}px)`,
        style,
      });
    }
  });
  return out;
}

/* ---------- posing: forward kinematics plus two-bone IK for the legs ---------- */
function solve(fig: Figure, pose: Pose): M[] {
  const local = new Map<string, { r: number; x: number; y: number }>();
  for (const [id, bp] of Object.entries(pose.bones)) local.set(id, { r: bp.r ?? 0, x: bp.x ?? 0, y: bp.y ?? 0 });

  const root = fig.bones[0];
  const rp = local.get(root.id) ?? { r: 0, x: 0, y: 0 };
  const rootM = about(root.px, root.py, rp.r, rp.x, rp.y);
  const rootA = rp.r / DEG;

  for (const L of fig.legs) {
    const fp = pose.feet?.[L.side] ?? {};
    const follow = pose.follow ?? 0;
    const [hx, hy] = apply(rootM, L.hip[0], L.hip[1]);
    /* planted: the offset is on the floor. riding: the offset is in body space and moves with the hips */
    const px = L.ankle[0] + (fp.x ?? 0), py = L.ankle[1] + (fp.y ?? 0);
    const [qx, qy] = apply(rootM, px, py);
    const ax = px + (qx - px) * follow, ay = py + (qy - py) * follow;
    const L1 = Math.hypot(L.knee[0] - L.hip[0], L.knee[1] - L.hip[1]);
    const L2 = Math.hypot(L.ankle[0] - L.knee[0], L.ankle[1] - L.knee[1]);
    const rest1 = Math.atan2(L.knee[1] - L.hip[1], L.knee[0] - L.hip[0]);
    const rest2 = Math.atan2(L.ankle[1] - L.knee[1], L.ankle[0] - L.knee[0]);
    const restBase = Math.atan2(L.ankle[1] - L.hip[1], L.ankle[0] - L.hip[0]);
    const restBend = wrap(rest1 - restBase);
    const sign = fp.k !== undefined && Math.abs(fp.k) > 1e-3 ? Math.sign(fp.k) : Math.abs(restBend) > 0.02 ? Math.sign(restBend) : L.bend;
    const d = Math.min(Math.max(Math.hypot(ax - hx, ay - hy), Math.abs(L1 - L2) + 1e-3), L1 + L2 - 1e-3);
    const alpha = Math.acos(Math.min(1, Math.max(-1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
    const a1 = Math.atan2(ay - hy, ax - hx) + sign * alpha;
    const kx = hx + L1 * Math.cos(a1), ky = hy + L1 * Math.sin(a1);
    const a2 = Math.atan2(ay - ky, ax - kx);
    const thigh = wrap(a1 - rest1 - rootA), shinW = wrap(a2 - rest2);
    const shin = wrap(shinW - (a1 - rest1));
    local.set(L.thigh, { r: thigh * DEG, x: 0, y: 0 });
    local.set(L.shin, { r: shin * DEG, x: 0, y: 0 });
    local.set(L.foot, { r: (fp.r ?? 0) + follow * rp.r - shinW * DEG, x: 0, y: 0 });
  }

  const world = new Map<string, M>();
  const out: M[] = [];
  for (const bone of fig.bones) {
    const lp = local.get(bone.id) ?? { r: 0, x: 0, y: 0 };
    const m = mul(bone.parent ? world.get(bone.parent) ?? I : I, about(bone.px, bone.py, lp.r, lp.x, lp.y));
    world.set(bone.id, m);
    out.push(m);
  }
  /* a turn about a vertical axis: squash x about the axis, after everything else */
  if (pose.spin) {
    const { axis } = pose.spin;
    /* never fully edge-on: a zero squash would leave nothing to draw or invert */
    const c = (pose.spin.c < 0 ? -1 : 1) * Math.max(Math.abs(pose.spin.c), 0.02);
    const S: M = [c, 0, 0, 1, axis - c * axis, 0];
    for (let i = 0; i < out.length; i++) out[i] = mul(S, out[i]);
  }
  return out;
}

/* ---------- the second gear: who is in their move, and how far ---------- */
type Sched = { target: 0 | 1; tChange: number; wFrom: number; start: number };
const ease = (t: number) => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};
function weightAt(s: Sched, b: number) {
  if (b <= s.tChange) return s.wFrom;
  return s.target ? s.wFrom + (1 - s.wFrom) * ease((b - s.tChange) / BLEND_IN) : s.wFrom * (1 - ease((b - s.tChange) / BLEND_OUT));
}

function readStore(): { box: Box; opacity: number; show: boolean } | null {
  try {
    const raw = window.localStorage.getItem(STORE);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function writeStore(v: { box: Box; opacity: number; show: boolean }) {
  try {
    window.localStorage.setItem(STORE, JSON.stringify(v));
  } catch {
    /* private window: the stretcher still works, it just forgets */
  }
}

type Handle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw" | "move";
const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

export default function Boogie({ variant = "full", className }: BoogieProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const mainRefs = useRef<HTMLDivElement[][]>(FIGURES.map(() => []));
  const reflRefs = useRef<HTMLDivElement[][]>(FIGURES.map(() => []));
  const holdRef = useRef(false);
  /* the dance clock, shared by the loop and the scale so moves land on the beat */
  const t0Ref = useRef(0);
  const sched = useRef<Sched[]>(FIGURES.map(() => ({ target: 0, tChange: 0, wFrom: 0, start: 0 })));
  const [gear, setGear] = useState<0 | 1>(0);
  /* for checking a move frame by frame: ?beat=N freezes the clock, ?gear=2 starts in the second gear */
  const frozenBeat = useRef<number | null>(null);

  const els = useMemo(() => FIGURES.map(elementsFor), []);
  const airs = useMemo(() => FIGURES.map((f, i) => airRunFor(f, els[i])), [els]);
  const airMain = useRef<Array<HTMLDivElement | null>>(FIGURES.map(() => null));
  const airRefl = useRef<Array<HTMLDivElement | null>>(FIGURES.map(() => null));

  const [scale, setScale] = useState(1);
  const [narrow, setNarrow] = useState(false);
  const [showRef, setShowRef] = useState(true);
  const [opacity, setOpacity] = useState(0.35);
  const [stretch, setStretch] = useState(false);
  const [hold, setHold] = useState(false);
  const [box, setBox] = useState<Box>(REF_DEFAULT);
  const [clean, setClean] = useState(variant === "embed");
  const loaded = useRef(false);

  const layout = narrow ? NARROW : WIDE;

  /* restore the stretcher, read ?clean (browser-only, so after mount to keep hydration clean) */
  useEffect(() => {
    const saved = readStore();
    if (saved) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setBox(saved.box);
      setOpacity(saved.opacity);
      setShowRef(saved.show);
    }
    const q = new URLSearchParams(window.location.search);
    if (q.has("clean")) setClean(true);
    if (q.has("beat")) frozenBeat.current = Number(q.get("beat")) || 0;
    if (q.get("gear") === "2") {
      setGear(1);
      sched.current = FIGURES.map((_, i) => ({ target: 1, tChange: i * STAGGER, wFrom: 0, start: i * STAGGER }));
    }
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (loaded.current) writeStore({ box, opacity, show: showRef });
  }, [box, opacity, showRef]);

  useEffect(() => {
    holdRef.current = hold;
  }, [hold]);

  /* fit the world box to the window */
  useEffect(() => {
    const fit = () => {
      const vw = window.innerWidth, vh = window.innerHeight;
      const isNarrow = vw < 768;
      const L = isNarrow ? NARROW : WIDE;
      const gutter = isNarrow ? 24 : 64;
      /* leave room under the dancers for the scale, and for the panel when it shows */
      const room = (clean ? 2 * gutter : 2 * gutter + 96) + 72;
      setNarrow(isNarrow);
      setScale(Math.min((vw - 2 * gutter) / L.w, (vh - room) / L.h));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [clean]);

  /* dance */
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    t0Ref.current = performance.now();
    const draw = (now: number) => {
      const beat = frozenBeat.current ?? ((now - t0Ref.current) / 1000) * (BPM / 60);
      const still = holdRef.current || reduce;
      const b = still ? 0 : beat;
      FIGURES.forEach((fig, fi) => {
        const groove = fig.pose(b);
        const move = MOVES[fig.id];
        const s = sched.current[fi];
        const w = move && !still ? weightAt(s, beat) : 0;
        const pose = w > 0 && move ? blendPose(fig, groove, move.pose(beat, beat - s.start), w) : groove;
        const ms = solve(fig, pose);
        const list = els[fi];
        /* the spray group rides the hips, so its dots move with the dancer instead of swimming */
        const air = airs[fi];
        let inv: M = I;
        if (air) {
          const rm = ms[0], gt = `matrix(${rm[0]},${rm[1]},${rm[2]},${rm[3]},${rm[4]},${rm[5]})`;
          inv = invert(rm);
          if (airMain.current[fi]) airMain.current[fi]!.style.transform = gt;
          if (airRefl.current[fi]) airRefl.current[fi]!.style.transform = gt;
        }
        for (let i = 0; i < list.length; i++) {
          const inAir = air && i >= air.start && i < air.end;
          const m = inAir ? mul(inv, ms[list[i].bone]) : ms[list[i].bone];
          const t = `matrix(${m[0]},${m[1]},${m[2]},${m[3]},${m[4]},${m[5]}) ${list[i].suffix}`;
          const a = mainRefs.current[fi][i], r = reflRefs.current[fi][i];
          if (a) a.style.transform = t;
          if (r) r.style.transform = t;
        }
      });
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [els, airs]);

  /* the scale moved: dancers go into their moves one by one, on the beat, and come back last first */
  const changeGear = useCallback((next: 0 | 1) => {
    setGear(next);
    const bNow = ((performance.now() - t0Ref.current) / 1000) * (BPM / 60);
    const first = Math.ceil(bNow);
    const n = FIGURES.length;
    sched.current = sched.current.map((s, i) => {
      if (s.target === next) return s;
      const order = next ? i : n - 1 - i;
      const tChange = first + order * (next ? STAGGER : 1);
      const wFrom = weightAt(s, bNow);
      return { target: next, tChange, wFrom, start: next && wFrom < 0.01 ? tChange : s.start };
    });
  }, []);

  /* the stretcher */
  const drag = useRef<{ h: Handle; x: number; y: number; box: Box } | null>(null);
  const onDown = useCallback(
    (h: Handle) => (e: ReactPointerEvent<HTMLElement>) => {
      e.preventDefault();
      e.stopPropagation();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      drag.current = { h, x: e.clientX, y: e.clientY, box };
    },
    [box],
  );
  const onMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d) return;
      const dx = (e.clientX - d.x) / scale, dy = (e.clientY - d.y) / scale;
      const b = { ...d.box };
      const min = 20;
      if (d.h === "move") {
        b.x += dx;
        b.y += dy;
      } else {
        if (d.h.includes("e")) b.w = Math.max(min, d.box.w + dx);
        if (d.h.includes("s")) b.h = Math.max(min, d.box.h + dy);
        if (d.h.includes("w")) {
          b.w = Math.max(min, d.box.w - dx);
          b.x = d.box.x + d.box.w - b.w;
        }
        if (d.h.includes("n")) {
          b.h = Math.max(min, d.box.h - dy);
          b.y = d.box.y + d.box.h - b.h;
        }
      }
      setBox(b);
    },
    [scale],
  );
  const onUp = useCallback(() => {
    drag.current = null;
  }, []);

  /* one dancer's parts, with the sprayed run wrapped in its airbrush group */
  const renderParts = (fi: number, layer: "main" | "refl") => {
    const refs = layer === "main" ? mainRefs : reflRefs;
    const air = airs[fi];
    const part = (el: El, i: number) => (
      <div
        key={el.key}
        className={styles.part}
        style={el.style}
        ref={(n) => {
          if (n) refs.current[fi][i] = n;
        }}
      />
    );
    const list = els[fi];
    if (!air) return list.map(part);
    return [
      ...list.slice(0, air.start).map((el, i) => part(el, i)),
      <div
        key="air"
        className={styles.air}
        style={{ width: layout.w, height: layout.h, filter: `url(#boogie-air-${FIGURES[fi].id})` }}
        ref={(n) => {
          (layer === "main" ? airMain : airRefl).current[fi] = n;
        }}
      >
        {list.slice(air.start, air.end).map((el, k) => part(el, air.start + k))}
      </div>,
      ...list.slice(air.end).map((el, k) => part(el, air.end + k)),
    ];
  };

  const sx = box.w / REF_SIZE, sy = box.h / BAND.h;
  const T = layout.text;
  const r1 = (v: number) => Math.round(v * 10) / 10;

  return (
    <div
      ref={stageRef}
      className={`${styles.root} ${className ?? ""}`}
      style={{ "--inv": 1 / scale } as CSSProperties}
    >
      <div className={styles.frame} style={{ width: layout.w * scale, height: layout.h * scale }}>
        <div className={styles.world} style={{ width: layout.w, height: layout.h, transform: `scale(${scale})` }}>
          {/* the airbrush: paint density dithered by noise into one spray, plus darker flecks in the core */}
          <svg className={styles.defs} width="0" height="0" aria-hidden>
            <defs>
              {FIGURES.map((fig, fi) => {
                const a = airs[fi];
                if (!a) return null;
                const r = a.region;
                return (
                  <filter
                    key={fig.id}
                    id={`boogie-air-${fig.id}`}
                    filterUnits="userSpaceOnUse"
                    x={r.x}
                    y={r.y}
                    width={r.w}
                    height={r.h}
                    colorInterpolationFilters="sRGB"
                  >
                    <feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 40 0" result="paint" />
                    <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="density" />
                    <feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves={2} seed={7} result="t" />
                    <feColorMatrix in="t" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  3.2 0 0 0 -1.1" result="noise" />
                    {/* soft dither: solid where thick, grainy in between, loose specks at the edge */}
                    <feComposite in="density" in2="noise" operator="arithmetic" k1={0} k2={1.3} k3={-0.5} k4={0} result="dots" />
                    <feComposite in="paint" in2="dots" operator="in" result="spray" />
                    <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={1} seed={21} result="t2" />
                    <feColorMatrix in="t2" type="matrix" values="0 0 0 0 0.25  0 0 0 0 0.05  0 0 0 0 0  2.8 0 0 0 -1.64" result="fleck" />
                    <feComposite in="fleck" in2="density" operator="in" result="core" />
                    <feComposite in="core" in2="spray" operator="atop" />
                  </filter>
                );
              })}
            </defs>
          </svg>

          {/* the reference, behind everything */}
          {showRef && !clean && (
            <div className={styles.ref} style={{ left: box.x, top: box.y, width: box.w, height: box.h, opacity }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={REF_SRC}
                alt=""
                draggable={false}
                style={{ width: REF_SIZE * sx, height: REF_SIZE * sy, top: -BAND.y * sy }}
              />
            </div>
          )}

          {/* the floor: each dancer upside down about their own floor line */}
          <div className={styles.reflections} style={{ opacity: REFLECT.alpha, filter: `blur(${REFLECT.blur}px)` }}>
            {FIGURES.map((fig, fi) => (
              <div
                key={fig.id}
                className={styles.figure}
                style={{
                  width: layout.w,
                  height: layout.h,
                  transform: `matrix(1,0,0,-1,0,${2 * fig.ground})`,
                  maskImage: `linear-gradient(to bottom, transparent ${fig.ground - REFLECT.fade}px, #000 ${fig.ground}px)`,
                  WebkitMaskImage: `linear-gradient(to bottom, transparent ${fig.ground - REFLECT.fade}px, #000 ${fig.ground}px)`,
                }}
              >
                {renderParts(fi, "refl")}
              </div>
            ))}
          </div>

          {/* the dancers */}
          {FIGURES.map((fig, fi) => (
            <div key={fig.id} className={styles.figure} style={{ width: layout.w, height: layout.h }}>
              {renderParts(fi, "main")}
            </div>
          ))}

          {/* the word */}
          <svg className={styles.word} width={layout.w} height={layout.h} role="img" aria-label="Boogie">
            <text x={T.x} y={T.mid + (CAP * T.size) / 2} textAnchor={T.anchor} className={`${styles.wordText} ${jakartaThin.className}`} fontSize={T.size}>
              BOOGIE
            </text>
          </svg>

          {/* the stretcher frame */}
          {showRef && stretch && !clean && (
            <div
              className={styles.stretch}
              style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
              onPointerDown={onDown("move")}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            >
              {HANDLES.map((h) => (
                <span
                  key={h}
                  className={`${styles.handle} ${styles[h]}`}
                  onPointerDown={onDown(h)}
                  onPointerMove={onMove}
                  onPointerUp={onUp}
                  onPointerCancel={onUp}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* the dance scale: groove, then the second gear */}
      <DanceScale value={gear} onChange={changeGear} />

      {!clean && (
        <div className={styles.panel}>
          <button type="button" className={styles.btn} aria-pressed={showRef} onClick={() => setShowRef((v) => !v)}>
            Reference
          </button>
          <label className={styles.range}>
            <span className={styles.label}>Opacity</span>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={opacity}
              disabled={!showRef}
              onChange={(e) => setOpacity(Number(e.target.value))}
            />
          </label>
          <button type="button" className={styles.btn} aria-pressed={stretch} disabled={!showRef} onClick={() => setStretch((v) => !v)}>
            Stretch
          </button>
          <button type="button" className={styles.btn} aria-pressed={hold} onClick={() => setHold((v) => !v)}>
            Hold pose
          </button>
          <button type="button" className={styles.btn} onClick={() => setBox(REF_DEFAULT)}>
            Reset
          </button>
          <span className={styles.readout}>
            <span>X {r1(box.x)}</span>
            <span>Y {r1(box.y)}</span>
            <span>W {r1(box.w)}</span>
            <span>H {r1(box.h)}</span>
          </span>
        </div>
      )}
    </div>
  );
}
