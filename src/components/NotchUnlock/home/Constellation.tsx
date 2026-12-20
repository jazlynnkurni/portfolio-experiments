"use client";

// Home 4, Constellation: the six orbs float around the headline, joined by
// hairlines like the "Orbits of Emotions" map on Cosmos, each named. Grab one
// and pull: the lines stretch, and on release it springs home with a wobble.

import { useCallback, useRef } from "react";
import { AURAS } from "../aura/auras";
import OrbStage, { type OrbDraw } from "../aura/OrbStage";
import s from "./home.module.css";
import type { HomeProps } from "./index";

// where each orb lives, as fractions of the page, and its size
const HOME = [
  { fx: 0.17, fy: 0.24, k: 1.0 },
  { fx: 0.83, fy: 0.21, k: 0.82 },
  { fx: 0.9, fy: 0.6, k: 0.95 },
  { fx: 0.7, fy: 0.84, k: 0.74 },
  { fx: 0.3, fy: 0.86, k: 0.88 },
  { fx: 0.1, fy: 0.62, k: 0.7 },
];
// the loop of hairlines around the headline, plus two across the corners
const EDGES: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 4], [1, 3]];

export default function Constellation({ show, w, h, cy }: HomeProps) {
  const r0 = Math.max(36, Math.min(w, h) * 0.07);
  const orbs = useRef<OrbDraw[]>([]);
  const lineRefs = useRef<(SVGLineElement | null)[]>([]);
  const labelRefs = useRef<(HTMLParagraphElement | null)[]>([]);
  const st = useRef(
    HOME.map(() => ({ x: 0, y: 0, vx: 0, vy: 0, ready: false })),
  );
  const drag = useRef({ i: -1, dx: 0, dy: 0, px: 0, py: 0 });

  const onFrame = useCallback(
    (t: number, dt: number) => {
      const K = 90;
      const C = 2 * 0.32 * Math.sqrt(K);
      const list: OrbDraw[] = HOME.map((hm, i) => {
        const p = st.current[i];
        const hx = hm.fx * w;
        const hy = hm.fy * h + 6 * Math.sin(t * 0.6 + i * 1.3);
        if (!p.ready) {
          p.x = hx;
          p.y = hy;
          p.ready = true;
        }
        if (drag.current.i === i) {
          p.vx = (drag.current.px + drag.current.dx - p.x) / Math.max(dt, 1e-3);
          p.vy = (drag.current.py + drag.current.dy - p.y) / Math.max(dt, 1e-3);
          p.x = drag.current.px + drag.current.dx;
          p.y = drag.current.py + drag.current.dy;
        } else {
          p.vx += (K * (hx - p.x) - C * p.vx) * dt;
          p.vy += (K * (hy - p.y) - C * p.vy) * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        }
        return { i, x: p.x, y: p.y, r: r0 * hm.k, shadow: 0 };
      });
      orbs.current = list;
      EDGES.forEach(([a, b], j) => {
        const l = lineRefs.current[j];
        if (!l) return;
        l.setAttribute("x1", String(list[a].x));
        l.setAttribute("y1", String(list[a].y));
        l.setAttribute("x2", String(list[b].x));
        l.setAttribute("y2", String(list[b].y));
      });
      list.forEach((o, i) => {
        const lab = labelRefs.current[i];
        if (lab) lab.style.transform = `translate(${o.x}px, ${o.y + o.r + 10}px) translateX(-50%)`;
      });
    },
    [w, h, r0],
  );

  const local = (e: React.PointerEvent) => {
    const b = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };

  return (
    <div
      className={s.layer}
      data-show={show}
      onPointerDown={(e) => {
        const p = local(e);
        const hit = orbs.current.find((o) => Math.hypot(p.x - o.x, p.y - o.y) < o.r);
        if (!hit) return;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // a synthetic pointer has nothing to capture
        }
        drag.current = { i: hit.i, dx: hit.x - p.x, dy: hit.y - p.y, px: p.x, py: p.y };
      }}
      onPointerMove={(e) => {
        const p = local(e);
        drag.current.px = p.x;
        drag.current.py = p.y;
        e.currentTarget.style.cursor = orbs.current.some((o) => Math.hypot(p.x - o.x, p.y - o.y) < o.r) || drag.current.i >= 0 ? "grab" : "";
      }}
      onPointerUp={() => {
        drag.current.i = -1;
      }}
    >
      <svg className={s.lines} aria-hidden>
        {EDGES.map((_, j) => (
          <line
            key={j}
            ref={(el) => {
              lineRefs.current[j] = el;
            }}
          />
        ))}
      </svg>
      <OrbStage orbsRef={orbs} onFrame={onFrame} paused={!show} className={s.canvas} />
      <h1 className={s.head} style={{ top: cy, transform: "translateY(-50%)" }}>
        you need a vibe check real quick.
      </h1>
      {AURAS.map((a, i) => (
        <p
          key={a.n}
          ref={(el) => {
            labelRefs.current[i] = el;
          }}
          className={s.label}
          data-on="true"
        >
          {a.name}.
        </p>
      ))}
    </div>
  );
}
