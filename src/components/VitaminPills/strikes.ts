"use client";

import { useEffect } from "react";
import { W, H, PILLS, LINES } from "./field";
import { BG_STEP, BG_CHAR_W } from "./ascii";
import { prefersReducedMotion } from "./motion";

/* Names in the index reach out to the pills. Each reach is a straight line
   that leaves the left end of a name and lands on the pill on its row. The
   character field bulges away from the line as it passes, the hit sends a
   ripple through the field, and the ripple shoves the pills it reaches. The
   struck pill is knocked hardest. Every push lives on the pill's own wrapper
   group, so it adds to whatever the direction is doing with the pill. */

export const MAX_STRIKES = 5;

export const BG_ROWS = Math.ceil(H / BG_STEP);
export const BG_COLS = Math.ceil(W / BG_CHAR_W) + 1;
const BG_X = Array.from({ length: BG_COLS }, (_, k) => -2 + k * BG_CHAR_W);
/** every row of the field places each glyph itself, so bent and resting rows line up */
export const BG_X_LIST = BG_X.map((x) => x.toFixed(1)).join(" ");
export const bgRowY = (y: number) => BG_STEP * (y + 0.8);

const GAP_MIN = 0.18; // seconds between reaches, scattered
const GAP_MAX = 0.7;
const HOLD = 0.22; // the line rests on the pill
const BACK = 0.38; // then draws back into its name

const BULGE = 9; // how far the field parts around a line
const BULGE_SIGMA = 15;
const RIPPLE = 11; // how far the ring pushes the field
const RIPPLE_SPEED = 300; // ring growth, cover units a second
const RIPPLE_WIDTH = 16;
const RIPPLE_DECAY = 2.4;
const RIPPLE_LIFE = 1.4;

const KICK = 340; // struck pill, leftward
const SHOVE = 150; // pills the ring reaches
const SHOVE_REACH = 220;
const K = 140; // pill spring
const C = 2 * Math.sqrt(K) * 0.5; // a soft recoil, then home

const LINE_STEP = LINES[1].y - LINES[0].y;
const accel = (p: number) => p * p * (3 - 2 * p) * p; // quick start, fastest into the hit
const settle = (p: number) => 1 - (1 - p) ** 3;

type Strike = {
  slot: number;
  pill: number;
  x0: number; // the name's left end
  x1: number; // the pill's right edge at launch
  y: number;
  t0: number;
  out: number; // seconds to reach the pill
  hitAt: number; // seconds, -1 until it lands
  tip: number; // current far end, x0 when drawn back
};

type Shove = { pill: number; at: number; vx: number; vy: number };

type Refs = {
  svg: React.RefObject<SVGSVGElement | null>;
  bases: React.RefObject<(SVGRectElement | null)[]>;
  knocks: React.RefObject<(SVGGElement | null)[]>;
  bolts: React.RefObject<(SVGPathElement | null)[]>;
  bgRows: React.RefObject<(SVGTextElement | null)[]>;
};

export function useStrikes({ svg, bases, knocks, bolts, bgRows }: Refs) {
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const pill = PILLS.map(() => ({ x: 0, y: 0, vx: 0, vy: 0, live: false }));
    const active: Strike[] = [];
    const shoves: Shove[] = [];
    const bent = new Array<boolean>(BG_ROWS).fill(false);
    const xs = new Array<string>(BG_COLS);
    const ys = new Array<string>(BG_COLS);
    let last = -1;
    let next = 0.4;
    let raf = 0;
    let start = 0;
    let prev = 0;

    const centres = () => {
      const s = svg.current;
      if (!s) return null;
      const box = s.getBoundingClientRect();
      if (!box.width) return null;
      const unit = W / box.width;
      return PILLS.map((_, i) => {
        const el = bases.current[i];
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return {
          cx: (r.left + r.width / 2 - box.left) * unit,
          cy: (r.top + r.height / 2 - box.top) * unit,
          right: (r.right - box.left) * unit,
        };
      });
    };

    const launch = (t: number) => {
      const free = Array.from({ length: MAX_STRIKES }, (_, k) => k).find((k) => !active.some((a) => a.slot === k));
      if (free === undefined) return;
      const live = centres();
      if (!live) return;
      for (let tries = 0; tries < 10; tries++) {
        const i = Math.floor(Math.random() * PILLS.length);
        const c = live[i];
        if (!c || i === last || active.some((a) => a.pill === i && a.hitAt < 0)) continue;
        // any name close to the pill's row may reach for it, so reaches come from all over the index
        const li = Math.round((c.cy - LINES[0].y) / LINE_STEP) + Math.round((Math.random() - 0.5) * 2);
        if (li < 0 || li >= LINES.length) continue;
        const line = LINES[li];
        const x0 = line.right - line.width - 3;
        const reach = x0 - c.right;
        if (reach < 12) continue;
        active.push({
          slot: free,
          pill: i,
          x0,
          x1: c.right,
          y: line.y,
          t0: t,
          out: 0.12 + reach / 3200,
          hitAt: -1,
          tip: x0,
        });
        last = i;
        return;
      }
    };

    const land = (a: Strike, t: number) => {
      a.hitAt = t;
      const p = pill[a.pill];
      p.vx -= KICK;
      p.vy += (Math.random() - 0.5) * 60;
      p.live = true;
      // the ring reaches the other pills in turn, nearest first
      const live = centres();
      if (!live) return;
      live.forEach((c, i) => {
        if (!c || i === a.pill) return;
        const dx = c.cx - a.x1;
        const dy = c.cy - a.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d > SHOVE_REACH) return;
        const f = (1 - d / SHOVE_REACH) ** 2 * SHOVE;
        shoves.push({ pill: i, at: t + d / RIPPLE_SPEED, vx: (dx / d) * f, vy: (dy / d) * f });
      });
    };

    const bendField = (t: number) => {
      for (let row = 0; row < BG_ROWS; row++) {
        const el = bgRows.current[row];
        if (!el) continue;
        const gy = bgRowY(row);
        // which reaches can touch this row at all
        const near = active.filter((a) => {
          const reaching = a.tip < a.x0 - 1 && Math.abs(gy - a.y) < BULGE_SIGMA * 3;
          const age = a.hitAt < 0 ? -1 : t - a.hitAt;
          const ring = age >= 0 && age < RIPPLE_LIFE && Math.abs(gy - a.y) < age * RIPPLE_SPEED + RIPPLE_WIDTH * 3;
          return reaching || ring;
        });
        if (near.length === 0) {
          if (bent[row]) {
            el.setAttribute("x", BG_X_LIST);
            el.setAttribute("y", gy.toFixed(1));
            bent[row] = false;
          }
          continue;
        }
        for (let k = 0; k < BG_COLS; k++) {
          const gx = BG_X[k];
          let px = 0;
          let py = 0;
          for (const a of near) {
            // part around the line while it is out
            if (a.tip < a.x0 - 1 && gx > a.tip - 24 && gx < a.x0 + 12) {
              const along = Math.min(1, Math.max(0, (gx - (a.tip - 24)) / 24), Math.max(0, (a.x0 + 12 - gx) / 12));
              const dy = gy - a.y;
              const push = BULGE * along * Math.exp(-(dy * dy) / (2 * BULGE_SIGMA * BULGE_SIGMA));
              py += Math.sign(dy || 1) * push;
            }
            // the ring from the hit
            if (a.hitAt >= 0) {
              const age = t - a.hitAt;
              if (age < RIPPLE_LIFE) {
                const dx = gx - a.x1;
                const dy = gy - a.y;
                const d = Math.hypot(dx, dy) || 1;
                const r = age * RIPPLE_SPEED;
                const band = Math.exp(-((d - r) ** 2) / (2 * RIPPLE_WIDTH * RIPPLE_WIDTH));
                const f = RIPPLE * band * Math.exp(-age * RIPPLE_DECAY);
                px += (dx / d) * f;
                py += (dy / d) * f;
              }
            }
          }
          xs[k] = (gx + px).toFixed(1);
          ys[k] = (gy + py).toFixed(1);
        }
        el.setAttribute("x", xs.join(" "));
        el.setAttribute("y", ys.join(" "));
        bent[row] = true;
      }
    };

    const frame = (now: number) => {
      if (!start) start = prev = now;
      const t = (now - start) / 1000;
      const dt = Math.min(0.033, (now - prev) / 1000);
      prev = now;

      if (t >= next) {
        launch(t);
        next = t + GAP_MIN + Math.random() * (GAP_MAX - GAP_MIN);
      }

      for (let k = active.length - 1; k >= 0; k--) {
        const a = active[k];
        const e = t - a.t0;
        if (e < a.out) {
          a.tip = a.x0 - (a.x0 - a.x1) * accel(e / a.out);
        } else {
          if (a.hitAt < 0) land(a, t);
          const after = t - a.hitAt;
          const back = Math.min(1, Math.max(0, after - HOLD) / BACK);
          a.tip = a.x1 + (a.x0 - a.x1) * settle(back);
          if (back >= 1 && after > RIPPLE_LIFE) {
            active.splice(k, 1);
            continue;
          }
        }
      }

      // draw the reaches, always straight
      for (let slot = 0; slot < MAX_STRIKES; slot++) {
        const path = bolts.current[slot];
        if (!path) continue;
        const a = active.find((s) => s.slot === slot);
        if (!a || a.tip >= a.x0 - 0.5) {
          path.setAttribute("opacity", "0");
          continue;
        }
        path.setAttribute("d", `M${a.x0.toFixed(1)} ${a.y.toFixed(1)}H${a.tip.toFixed(1)}`);
        path.setAttribute("opacity", "1");
      }

      bendField(t);

      // shoves land when the ring reaches them
      for (let k = shoves.length - 1; k >= 0; k--) {
        const s = shoves[k];
        if (t < s.at) continue;
        const p = pill[s.pill];
        p.vx += s.vx;
        p.vy += s.vy;
        p.live = true;
        shoves.splice(k, 1);
      }

      pill.forEach((b, i) => {
        if (!b.live) return;
        b.vx += (-K * b.x - C * b.vx) * dt;
        b.vy += (-K * b.y - C * b.vy) * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        const g = knocks.current[i];
        if (Math.abs(b.x) + Math.abs(b.y) < 0.05 && Math.abs(b.vx) + Math.abs(b.vy) < 0.5) {
          b.x = b.y = b.vx = b.vy = 0;
          b.live = false;
          g?.removeAttribute("transform");
        } else g?.setAttribute("transform", `translate(${b.x.toFixed(2)} ${b.y.toFixed(2)})`);
      });

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [svg, bases, knocks, bolts, bgRows]);
}
