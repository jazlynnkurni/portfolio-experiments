"use client";

// Home 2, Ring: the six orbs ride a tilted ring around the headline, nearer
// ones bigger, like the ring of mixed-size orbs on Cosmos. It turns slowly;
// drag sideways to spin it, hover an orb to stop the ring and read its name.

import { useCallback, useRef } from "react";
import { AURAS } from "../aura/auras";
import OrbStage, { type OrbDraw } from "../aura/OrbStage";
import s from "./home.module.css";
import type { HomeProps } from "./index";

export default function Ring({ show, w, h, cx, cy }: HomeProps) {
  const orbs = useRef<OrbDraw[]>([]);
  const labelRef = useRef<HTMLParagraphElement>(null);
  const st = useRef({ ang: 0, vel: 0.12, drag: false, lastX: 0, px: -1, py: -1, hover: -1 });
  const rx = Math.min(w * 0.38, 560);
  const ry = Math.min(h * 0.3, 280);
  const r0 = Math.max(40, Math.min(w, h) * 0.075);

  const onFrame = useCallback(
    (_t: number, dt: number) => {
      const z = st.current;
      // the ring coasts back to its slow turn, and stops under the pointer
      const target = z.hover >= 0 ? 0 : 0.12;
      if (!z.drag) z.vel += (target - z.vel) * Math.min(1, dt * 2.5);
      z.ang += z.vel * dt;
      const list: OrbDraw[] = AURAS.map((_, i) => {
        const th = z.ang + (i * Math.PI * 2) / AURAS.length;
        const depth = (Math.sin(th) + 1) / 2;
        return { i, x: cx + rx * Math.cos(th), y: cy + ry * Math.sin(th), r: r0 * (0.7 + 0.5 * depth), shadow: 0.5 + 0.5 * depth };
      });
      // which orb is under the pointer, nearest first
      let hover = -1;
      for (const o of [...list].sort((a, b) => b.r - a.r)) {
        if (Math.hypot(z.px - o.x, z.py - o.y) < o.r) {
          hover = o.i;
          break;
        }
      }
      z.hover = z.drag ? -1 : hover;
      orbs.current = list.sort((a, b) => a.r - b.r);
      const lab = labelRef.current;
      if (lab) {
        const o = list.find((x) => x.i === z.hover);
        lab.dataset.on = String(Boolean(o));
        if (o) {
          lab.textContent = `${AURAS[o.i].name}.`;
          lab.style.transform = `translate(${o.x}px, ${o.y + o.r * 1.15}px) translateX(-50%)`;
        }
      }
    },
    [cx, cy, rx, ry, r0],
  );

  const onMove = (e: React.PointerEvent) => {
    const z = st.current;
    const b = e.currentTarget.getBoundingClientRect();
    z.px = e.clientX - b.left;
    z.py = e.clientY - b.top;
    if (z.drag) {
      z.vel = ((e.clientX - z.lastX) / rx) * 30;
      z.ang += (e.clientX - z.lastX) / rx;
      z.lastX = e.clientX;
    }
  };

  return (
    <div
      className={s.layer}
      data-show={show}
      onPointerMove={onMove}
      onPointerLeave={() => {
        st.current.px = -1;
        st.current.drag = false;
      }}
      onPointerDown={(e) => {
        st.current.drag = true;
        st.current.lastX = e.clientX;
      }}
      onPointerUp={() => {
        st.current.drag = false;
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
