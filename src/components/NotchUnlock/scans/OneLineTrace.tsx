"use client";

// 4 · One-line trace. A sparkler draws your face as one continuous contour:
// the oval, then each eye, then the lips. The tip is a hot white point that
// crackles, throwing short forked sparks and falling embers, and leaves a
// light yellow glowing line. When it closes, the whole outline crackles once
// and it unlocks. It rides the live landmarks, so it follows you as it draws.

import { useMemo, useRef } from "react";
import { visionModule, type Pt } from "../face";
import { clamp01, INK } from "../motion";
import { type ScanProps, useOnce, useOverlay } from "./shared";
import s from "../notch.module.css";

type Conn = { start: number; end: number };

// sparkler light: a white hot core, pale yellow glow, warmer embers
const CORE = "#fff4c2";
const GLOW = "#ffd95a";
const WARM = "#ffb21e";

/** a crackle: a short jagged streak, maybe forked, gone in a blink */
type Spark = { pts: Pt[]; fork: Pt[] | null; born: number; life: number };
/** an ember: a hot dot thrown off the tip, falling and cooling */
type Ember = { x: number; y: number; vx: number; vy: number; born: number; life: number };

function crackle(x: number, y: number, t: number, reach: number): Spark {
  const a = Math.random() * Math.PI * 2;
  const len = reach * (0.35 + Math.random() * 0.65);
  const pts: Pt[] = [{ x, y }];
  let px = x;
  let py = y;
  let ang = a;
  const n = 2 + Math.floor(Math.random() * 2);
  for (let i = 0; i < n; i++) {
    ang += (Math.random() - 0.5) * 1.1;
    px += Math.cos(ang) * (len / n);
    py += Math.sin(ang) * (len / n);
    pts.push({ x: px, y: py });
  }
  let fork: Pt[] | null = null;
  if (Math.random() < 0.45) {
    const m = pts[1];
    const fa = a + (Math.random() < 0.5 ? -1 : 1) * (0.6 + Math.random() * 0.6);
    fork = [m, { x: m.x + Math.cos(fa) * len * 0.4, y: m.y + Math.sin(fa) * len * 0.4 }];
  }
  return { pts, fork, born: t, life: 0.05 + Math.random() * 0.09 };
}

/** walks a set of connections into closed loops of landmark indices */
function loops(conns: Conn[]) {
  const adj = new Map<number, number[]>();
  for (const c of conns) {
    (adj.get(c.start) ?? adj.set(c.start, []).get(c.start)!).push(c.end);
    (adj.get(c.end) ?? adj.set(c.end, []).get(c.end)!).push(c.start);
  }
  const used = new Set<string>();
  const key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const out: number[][] = [];
  for (const c of conns) {
    if (used.has(key(c.start, c.end))) continue;
    const loop = [c.start];
    let prev = c.start;
    let cur = c.end;
    used.add(key(prev, cur));
    while (cur !== c.start) {
      loop.push(cur);
      const next = (adj.get(cur) ?? []).find((n) => n !== prev && !used.has(key(cur, n)));
      if (next === undefined) break;
      used.add(key(cur, next));
      prev = cur;
      cur = next;
    }
    loop.push(c.start);
    out.push(loop);
  }
  return out;
}

/** a stand-in face for when the camera is off, in lens pixels */
function genericFace(R: number): Pt[] {
  const pts: Pt[] = [];
  const ell = (cx: number, cy: number, rx: number, ry: number, n: number, a0 = -Math.PI / 2) => {
    for (let i = 0; i <= n; i++) {
      const a = a0 + (i / n) * Math.PI * 2;
      pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
    }
  };
  ell(R, R * 1.04, R * 0.5, R * 0.66, 60);
  ell(R - R * 0.2, R * 0.9, R * 0.09, R * 0.045, 24, Math.PI);
  ell(R + R * 0.2, R * 0.9, R * 0.09, R * 0.045, 24, Math.PI);
  for (let i = 0; i <= 20; i++) {
    const u = i / 20;
    pts.push({ x: R + (u - 0.5) * R * 0.36, y: R * 1.36 + Math.sin(u * Math.PI) * R * 0.06 });
  }
  return pts;
}

export default function OneLineTrace({ faceRef, R, M, onDone }: ScanProps) {
  const S = 2 * (R + M);
  const st = useRef({ q: 0, done: -1, sparks: [] as Spark[], embers: [] as Ember[] });
  const finish = useOnce(onDone);

  const order = useMemo(() => {
    const v = visionModule();
    if (!v) return null;
    const F = v.FaceLandmarker;
    const lips = loops(F.FACE_LANDMARKS_LIPS).sort((a, b) => b.length - a.length)[0];
    const seq = [
      ...(loops(F.FACE_LANDMARKS_FACE_OVAL)[0] ?? []),
      ...(loops(F.FACE_LANDMARKS_RIGHT_EYE)[0] ?? []),
      ...(loops(F.FACE_LANDMARKS_LEFT_EYE)[0] ?? []),
      ...(lips ?? []),
    ];
    return seq;
  }, []);
  const generic = useMemo(() => genericFace(R), [R]);

  const ref = useOverlay(S, (ctx, t, dt) => {
    const face = faceRef.current;
    const z = st.current;
    ctx.clearRect(0, 0, S, S);

    // a shade over the lens, like dusk, so the sparkler light reads on any face
    ctx.fillStyle = INK;
    ctx.globalAlpha = 0.38 * clamp01(t / 0.3);
    ctx.beginPath();
    ctx.arc(R + M, R + M, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    const pts = face.pts && order ? order.map((i) => face.pts![i]) : generic;
    if (face.present) z.q = Math.min(1, z.q + dt / 2.8);

    const len = [0];
    for (let i = 1; i < pts.length; i++) {
      len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    }
    const goal = z.q * len[len.length - 1];

    // the drawn line, and where the tip is
    const trail = new Path2D();
    trail.moveTo(pts[0].x, pts[0].y);
    let tip = pts[0];
    for (let i = 1; i < pts.length; i++) {
      if (len[i] <= goal) {
        trail.lineTo(pts[i].x, pts[i].y);
        tip = pts[i];
      } else {
        const u = (goal - len[i - 1]) / Math.max(1e-6, len[i] - len[i - 1]);
        tip = { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * u, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * u };
        trail.lineTo(tip.x, tip.y);
        break;
      }
    }
    /** a point somewhere on the drawn line */
    const along = () => {
      const d = Math.random() * goal;
      let i = 1;
      while (i < len.length - 1 && len[i] < d) i++;
      const u = (d - len[i - 1]) / Math.max(1e-6, len[i] - len[i - 1]);
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * u, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * u };
    };

    // feed the fire: the tip crackles while it draws, the whole line once it closes
    const burning = z.q < 1 && face.present;
    const finale = z.done >= 0 && t - z.done < 0.45;
    if (burning) {
      for (let k = 0; k < 9; k++) z.sparks.push(crackle(tip.x, tip.y, t, R * 0.2));
      for (let k = 0; k < 3; k++) {
        const a = Math.random() * Math.PI * 2;
        const v = 60 + Math.random() * 140;
        z.embers.push({ x: tip.x, y: tip.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, born: t, life: 0.35 + Math.random() * 0.45 });
      }
      // now and then the cooling line pops too
      if (Math.random() < 0.35 && goal > 0) {
        const p = along();
        z.sparks.push(crackle(p.x, p.y, t, R * 0.07));
      }
    }
    if (finale && goal > 0) {
      for (let k = 0; k < 14; k++) {
        const p = along();
        z.sparks.push(crackle(p.x, p.y, t, R * 0.12));
      }
    }
    z.sparks = z.sparks.filter((k) => t - k.born < k.life);
    z.embers = z.embers.filter((e) => t - e.born < e.life);

    const flick = 0.82 + 0.18 * Math.random();
    ctx.save();
    ctx.translate(M, M);
    ctx.globalCompositeOperation = "lighter";
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // the light yellow line, a soft glow under a bright thin core
    ctx.shadowColor = GLOW;
    ctx.shadowBlur = 12;
    ctx.strokeStyle = GLOW;
    ctx.globalAlpha = 0.55 * flick;
    ctx.lineWidth = z.done >= 0 ? 3.2 : 2.6;
    ctx.stroke(trail);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = CORE;
    ctx.globalAlpha = 0.9 * flick;
    ctx.lineWidth = 1.1;
    ctx.stroke(trail);

    // crackles: white at birth, yellow as they die
    for (const k of z.sparks) {
      const u = (t - k.born) / k.life;
      ctx.globalAlpha = 1 - u;
      ctx.strokeStyle = u < 0.4 ? CORE : GLOW;
      ctx.lineWidth = 1.2 * (1 - u) + 0.4;
      ctx.beginPath();
      ctx.moveTo(k.pts[0].x, k.pts[0].y);
      for (let i = 1; i < k.pts.length; i++) ctx.lineTo(k.pts[i].x, k.pts[i].y);
      if (k.fork) {
        ctx.moveTo(k.fork[0].x, k.fork[0].y);
        ctx.lineTo(k.fork[1].x, k.fork[1].y);
      }
      ctx.stroke();
    }

    // embers fall and cool from pale yellow to warm orange
    for (const e of z.embers) {
      e.vy += 420 * dt;
      e.vx *= 1 - 1.5 * dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      const u = (t - e.born) / e.life;
      ctx.globalAlpha = (1 - u) * 0.9;
      ctx.fillStyle = u < 0.5 ? GLOW : WARM;
      ctx.beginPath();
      ctx.arc(e.x, e.y, 1.3 * (1 - u) + 0.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // the hot point at the tip
    if (burning) {
      const g = ctx.createRadialGradient(tip.x, tip.y, 0, tip.x, tip.y, 18);
      g.addColorStop(0, "rgba(255,244,194,1)");
      g.addColorStop(0.25, "rgba(255,217,90,0.75)");
      g.addColorStop(1, "rgba(255,178,30,0)");
      ctx.globalAlpha = flick;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, 18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    if (z.q >= 1 && z.done < 0) z.done = t;
    if (z.done >= 0 && t - z.done > 0.5) finish();
  });

  return <canvas ref={ref} className={s.overlay} style={{ width: S, height: S }} />;
}
