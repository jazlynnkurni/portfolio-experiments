"use client";

import { useEffect, useRef } from "react";
import Plate from "./Plate";
import { PILLS, LINES, W, H } from "./field";
import { prefersReducedMotion } from "./motion";

const R = 130; // reach of the hand, cover units
const PUSH = 56;
const LEAN = 22;
const K = 180; // spring stiffness
const C = 2 * Math.sqrt(K) * 0.62; // a little under critical, one soft overshoot

type Body = { x: number; y: number; vx: number; vy: number };

/** 5 · the pills spring away from the pointer, names near it lean aside */
export default function Nudge() {
  const svg = useRef<SVGSVGElement>(null);
  const pills = useRef<(SVGGElement | null)[]>([]);
  const lines = useRef<(SVGGElement | null)[]>([]);
  const hand = useRef<{ x: number; y: number } | null>(null);
  const bodies = useRef<Body[]>(PILLS.map(() => ({ x: 0, y: 0, vx: 0, vy: 0 })));
  const leans = useRef<Body[]>(LINES.map(() => ({ x: 0, y: 0, vx: 0, vy: 0 })));
  const raf = useRef(0);
  const last = useRef(0);

  const step = (now: number) => {
    const dt = Math.min(0.033, (now - (last.current || now)) / 1000) || 0.016;
    last.current = now;
    const h = hand.current;
    let moving = false;
    const spring = (b: Body, tx: number, ty: number) => {
      b.vx += (K * (tx - b.x) - C * b.vx) * dt;
      b.vy += (K * (ty - b.y) - C * b.vy) * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (Math.abs(b.vx) + Math.abs(b.vy) > 0.02 || Math.abs(b.x - tx) + Math.abs(b.y - ty) > 0.05) moving = true;
      else {
        b.x = tx;
        b.y = ty;
        b.vx = b.vy = 0;
      }
    };
    PILLS.forEach((p, i) => {
      let tx = 0;
      let ty = 0;
      if (h) {
        const dx = p.x - h.x;
        const dy = p.y - h.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < R) {
          const f = (1 - d / R) ** 2 * PUSH;
          tx = (dx / d) * f;
          ty = (dy / d) * f;
        }
      }
      const b = bodies.current[i];
      spring(b, tx, ty);
      pills.current[i]?.setAttribute("transform", `translate(${b.x.toFixed(2)} ${b.y.toFixed(2)})`);
    });
    LINES.forEach((l, i) => {
      let tx = 0;
      if (h) {
        const lx = l.right - l.width / 2;
        const d = Math.hypot(lx - h.x, (l.y - h.y) * 1.6);
        if (d < R) tx = -((1 - d / R) ** 2) * LEAN;
      }
      const b = leans.current[i];
      spring(b, tx, 0);
      lines.current[i]?.setAttribute("transform", `translate(${b.x.toFixed(2)} 0)`);
    });
    // dead still once settled: stop the loop until the pointer moves again
    raf.current = moving ? requestAnimationFrame(step) : 0;
    if (!raf.current) last.current = 0;
  };

  const wake = () => {
    if (!raf.current) raf.current = requestAnimationFrame(step);
  };

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  return (
    <Plate
      svgRef={svg}
      pillRefs={pills}
      lineRefs={lines}
      interactive
      onPointerMove={(e) => {
        if (prefersReducedMotion() || !svg.current) return;
        const r = svg.current.getBoundingClientRect();
        hand.current = { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
        wake();
      }}
      onPointerLeave={() => {
        hand.current = null;
        wake();
      }}
    />
  );
}
