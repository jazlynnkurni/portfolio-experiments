"use client";

// Home 5, Marbles: the six orbs drip out of the notch one after another, fall,
// bounce and settle in a pile at the foot of the page. Pick one up and fling
// it; hover one to read its name.

import { useCallback, useRef } from "react";
import { AURAS } from "../aura/auras";
import OrbStage, { type OrbDraw } from "../aura/OrbStage";
import s from "./home.module.css";
import type { HomeProps } from "./index";

type Ball = { x: number; y: number; vx: number; vy: number; born: boolean };

const G = 1800;
const BOUNCE = 0.42;

export default function Marbles({ show, w, h, cx, cy }: HomeProps) {
  const r = Math.max(36, Math.min(w, h) * 0.065);
  const floor = h - 96;
  const orbs = useRef<OrbDraw[]>([]);
  const labelRef = useRef<HTMLParagraphElement>(null);
  const balls = useRef<Ball[]>(AURAS.map(() => ({ x: 0, y: 0, vx: 0, vy: 0, born: false })));
  const hand = useRef({ i: -1, px: 0, py: 0, lx: 0, ly: 0, vx: 0, vy: 0, hover: -1, hx: -1, hy: -1 });

  const onFrame = useCallback(
    (t: number, dt: number) => {
      const B = balls.current;
      const hd = hand.current;
      // one drips out of the notch every 0.4 s, from 0.6 s in
      B.forEach((b, i) => {
        if (!b.born && t > 0.6 + i * 0.4) {
          b.born = true;
          b.x = cx + (i % 2 ? 1 : -1) * 6;
          b.y = 32 + r * 0.2;
          b.vx = (i % 2 ? 1 : -1) * (60 + 40 * ((i * 37) % 5));
          b.vy = 80;
        }
      });
      const n = 3;
      const h2 = dt / n;
      for (let step = 0; step < n; step++) {
        B.forEach((b, i) => {
          if (!b.born) return;
          if (hd.i === i) {
            b.vx = (hd.px - b.x) / Math.max(h2 * n, 1e-3);
            b.vy = (hd.py - b.y) / Math.max(h2 * n, 1e-3);
            b.x = hd.px;
            b.y = hd.py;
            return;
          }
          b.vy += G * h2;
          b.x += b.vx * h2;
          b.y += b.vy * h2;
          if (b.y > floor - r) {
            b.y = floor - r;
            b.vy = -b.vy * BOUNCE;
            b.vx *= 0.92;
            if (Math.abs(b.vy) < 30) b.vy = 0;
          }
          if (b.x < 24 + r) {
            b.x = 24 + r;
            b.vx = Math.abs(b.vx) * BOUNCE;
          }
          if (b.x > w - 24 - r) {
            b.x = w - 24 - r;
            b.vx = -Math.abs(b.vx) * BOUNCE;
          }
        });
        // marbles push each other apart and trade momentum
        for (let a = 0; a < B.length; a++) {
          for (let c = a + 1; c < B.length; c++) {
            const p = B[a];
            const q = B[c];
            if (!p.born || !q.born) continue;
            const dx = q.x - p.x;
            const dy = q.y - p.y;
            const d = Math.hypot(dx, dy) || 1e-3;
            if (d >= 2 * r) continue;
            const nx = dx / d;
            const ny = dy / d;
            const push = (2 * r - d) / 2;
            const pHeld = hd.i === a;
            const qHeld = hd.i === c;
            if (!pHeld) {
              p.x -= nx * push * (qHeld ? 2 : 1);
              p.y -= ny * push * (qHeld ? 2 : 1);
            }
            if (!qHeld) {
              q.x += nx * push * (pHeld ? 2 : 1);
              q.y += ny * push * (pHeld ? 2 : 1);
            }
            const rel = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
            if (rel < 0) {
              const j = -(1 + BOUNCE) * rel * 0.5;
              if (!pHeld) {
                p.vx -= j * nx;
                p.vy -= j * ny;
              }
              if (!qHeld) {
                q.vx += j * nx;
                q.vy += j * ny;
              }
            }
          }
        }
      }
      // rolling friction once they sit on the floor
      B.forEach((b) => {
        if (b.y >= floor - r - 0.5) b.vx *= Math.pow(0.2, dt);
      });

      orbs.current = B.map((b, i) => ({
        i,
        x: b.x,
        y: b.y,
        r: b.born ? r : 0,
        shadow: Math.max(0, 1 - (floor - (b.y + r)) / 160),
      }));

      // hover label
      let hover = -1;
      B.forEach((b, i) => {
        if (b.born && Math.hypot(hd.hx - b.x, hd.hy - b.y) < r) hover = i;
      });
      hd.hover = hover;
      const lab = labelRef.current;
      if (lab) {
        const i = hd.i >= 0 ? hd.i : hover;
        lab.dataset.on = String(i >= 0);
        if (i >= 0) {
          lab.textContent = `${AURAS[i].name}.`;
          lab.style.transform = `translate(${B[i].x}px, ${B[i].y - r - 28}px) translateX(-50%)`;
        }
      }
    },
    [w, cx, r, floor],
  );

  const local = (e: React.PointerEvent) => {
    const b = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };

  return (
    <div
      className={s.layer}
      data-show={show}
      style={{ cursor: "default" }}
      onPointerDown={(e) => {
        const p = local(e);
        const i = balls.current.findIndex((b) => b.born && Math.hypot(p.x - b.x, p.y - b.y) < r);
        if (i < 0) return;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // a synthetic pointer has nothing to capture
        }
        Object.assign(hand.current, { i, px: p.x, py: p.y });
      }}
      onPointerMove={(e) => {
        const p = local(e);
        const hd = hand.current;
        hd.hx = p.x;
        hd.hy = p.y;
        if (hd.i >= 0) {
          hd.px = Math.max(24 + r, Math.min(w - 24 - r, p.x));
          hd.py = Math.min(floor - r, p.y);
        }
        e.currentTarget.style.cursor = hd.i >= 0 ? "grabbing" : hd.hover >= 0 ? "grab" : "default";
      }}
      onPointerUp={() => {
        hand.current.i = -1;
      }}
      onPointerLeave={() => {
        hand.current.hx = -1;
      }}
    >
      <OrbStage orbsRef={orbs} onFrame={onFrame} paused={!show} className={s.canvas} />
      <h1 className={s.head} style={{ top: cy, transform: "translateY(-50%)" }}>
        you need a vibe check real quick.
      </h1>
      <p ref={labelRef} className={s.label} data-on="false" />
    </div>
  );
}
