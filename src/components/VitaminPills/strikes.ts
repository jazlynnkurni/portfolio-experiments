"use client";

import { useEffect } from "react";
import { W, PILLS, LINES } from "./field";
import { prefersReducedMotion } from "./motion";

/* Now and then a name in the index shoots out to the left until it hits a
   pill on its row. The pill is knocked aside and springs home, the line pulls
   back into the index. Pills are picked in random order, never the same one
   twice running. The knock lives on its own wrapper group, so it adds to
   whatever the direction is doing with the pill. */

export const MAX_STRIKES = 2;

const GAP_MIN = 0.9; // seconds between strikes
const GAP_MAX = 2.6;
const HOLD = 0.12; // the line rests against the pill
const BACK = 0.3; // and pulls back
const KICK = 300; // cover units per second, leftward
const K = 150; // knock spring
const C = 2 * Math.sqrt(K) * 0.45; // under-damped: one recoil, then home

const LINE_STEP = LINES[1].y - LINES[0].y;
const accel = (p: number) => p * p * p; // a strike speeds into the hit
const settle = (p: number) => 1 - (1 - p) ** 3;

type Strike = {
  slot: number;
  pill: number;
  x0: number; // the name's left end
  x1: number; // the pill's right edge at launch
  y: number;
  t0: number;
  out: number; // seconds to reach the pill
  hit: boolean;
};

type Refs = {
  svg: React.RefObject<SVGSVGElement | null>;
  bases: React.RefObject<(SVGRectElement | null)[]>;
  knocks: React.RefObject<(SVGGElement | null)[]>;
  bolts: React.RefObject<(SVGRectElement | null)[]>;
};

export function useStrikes({ svg, bases, knocks, bolts }: Refs) {
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const knock = PILLS.map(() => ({ x: 0, v: 0, live: false }));
    const active: Strike[] = [];
    let last = -1;
    let next = 0.8;
    let raf = 0;
    let start = 0;
    let prev = 0;

    const launch = (t: number) => {
      const s = svg.current;
      const free = [0, 1].find((k) => !active.some((a) => a.slot === k));
      if (!s || free === undefined) return;
      const box = s.getBoundingClientRect();
      if (!box.width) return;
      const unit = W / box.width;
      // a few tries for a pill that sits clear of the index on some row
      for (let tries = 0; tries < 8; tries++) {
        const i = Math.floor(Math.random() * PILLS.length);
        if (i === last || active.some((a) => a.pill === i)) continue;
        const el = bases.current[i];
        if (!el) continue;
        const r = el.getBoundingClientRect();
        const cy = (r.top + r.height / 2 - box.top) * unit;
        const right = (r.right - box.left) * unit;
        const li = Math.round((cy - LINES[0].y) / LINE_STEP);
        if (li < 0 || li >= LINES.length) continue;
        const line = LINES[li];
        const x0 = line.right - line.width - 3;
        const reach = x0 - right;
        if (reach < 12) continue;
        active.push({ slot: free, pill: i, x0, x1: right, y: line.y, t0: t, out: 0.16 + reach / 2200, hit: false });
        last = i;
        return;
      }
    };

    const frame = (now: number) => {
      if (!start) start = prev = now;
      const t = (now - start) / 1000;
      const dt = Math.min(0.033, (now - prev) / 1000);
      prev = now;

      if (t >= next) {
        if (active.length < MAX_STRIKES) launch(t);
        next = t + GAP_MIN + Math.random() * (GAP_MAX - GAP_MIN);
      }

      for (let k = active.length - 1; k >= 0; k--) {
        const a = active[k];
        const e = t - a.t0;
        const bolt = bolts.current[a.slot];
        let tip: number;
        if (e < a.out) {
          tip = a.x0 - (a.x0 - a.x1) * accel(e / a.out);
        } else {
          if (!a.hit) {
            a.hit = true;
            knock[a.pill].v -= KICK;
            knock[a.pill].live = true;
          }
          const back = Math.max(0, e - a.out - HOLD) / BACK;
          tip = a.x1 + (a.x0 - a.x1) * settle(Math.min(1, back));
          if (back >= 1) {
            bolt?.setAttribute("opacity", "0");
            active.splice(k, 1);
            continue;
          }
        }
        if (bolt) {
          bolt.setAttribute("x", tip.toFixed(1));
          bolt.setAttribute("y", (a.y - 1.7).toFixed(1));
          bolt.setAttribute("width", Math.max(0, a.x0 - tip).toFixed(1));
          bolt.setAttribute("opacity", "1");
        }
      }

      knock.forEach((b, i) => {
        if (!b.live) return;
        b.v += (-K * b.x - C * b.v) * dt;
        b.x += b.v * dt;
        const g = knocks.current[i];
        if (Math.abs(b.x) < 0.05 && Math.abs(b.v) < 0.5) {
          b.x = b.v = 0;
          b.live = false;
          g?.removeAttribute("transform");
        } else g?.setAttribute("transform", `translate(${b.x.toFixed(2)} 0)`);
      });

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [svg, bases, knocks, bolts]);
}
