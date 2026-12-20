"use client";

// Home 3, Index (Editorial.tsx): an editorial list of the six auras under the headline, in
// thin type. Hover a name and its orb floats beside the pointer; tap on a
// phone. One orb at a time, never a row.

import { useCallback, useRef, useState } from "react";
import { AURAS } from "../aura/auras";
import OrbStage, { type OrbDraw } from "../aura/OrbStage";
import { ease } from "../motion";
import s from "./home.module.css";
import type { HomeProps } from "./index";

export default function Editorial({ show, w, h }: HomeProps) {
  const headTop = Math.round(Math.max(96, h * 0.13));
  const listTop = headTop + 168;
  const r = Math.round(Math.max(56, Math.min(96, Math.min(w, h) * 0.1)));
  const [on, setOn] = useState(-1);
  const orbs = useRef<OrbDraw[]>([]);
  const st = useRef({ x: w / 2, y: listTop, tx: w / 2, ty: listTop, vx: 0, vy: 0, on: -1, k: 0, i: 0 });

  const onFrame = useCallback(
    (_t: number, dt: number) => {
      const z = st.current;
      // a soft spring after the pointer, offset so the orb never hides the name
      const K = 140;
      const C = 2 * 0.8 * Math.sqrt(K);
      z.vx += (K * (z.tx - z.x) - C * z.vx) * dt;
      z.vy += (K * (z.ty - z.y) - C * z.vy) * dt;
      z.x += z.vx * dt;
      z.y += z.vy * dt;
      if (z.on >= 0) z.i = z.on;
      z.k = Math.max(0, Math.min(1, z.k + (z.on >= 0 ? dt : -dt) / 0.25));
      const e = ease(z.k);
      orbs.current = e > 0 ? [{ i: z.i, x: z.x, y: z.y, r: r * (0.75 + 0.25 * e), alpha: e, shadow: 0.6 }] : [];
    },
    [r],
  );

  const aim = (e: React.PointerEvent) => {
    const z = st.current;
    const b = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - b.left;
    z.tx = px + (px > w / 2 ? -r * 1.6 : r * 1.6);
    z.ty = e.clientY - b.top;
  };

  const pick = (i: number) => {
    st.current.on = i;
    setOn(i);
  };

  return (
    <div className={s.layer} data-show={show} onPointerMove={aim} onPointerDown={aim}>
      <OrbStage orbsRef={orbs} onFrame={onFrame} paused={!show} className={s.canvas} />
      <h1 className={s.head} style={{ top: headTop }}>
        you need a vibe check real quick.
      </h1>
      <ul className={s.names} style={{ top: listTop }} onPointerLeave={() => pick(-1)}>
        {AURAS.map((a, i) => (
          <li key={a.n}>
            <span className={s.name} data-on={on === i} onPointerEnter={() => pick(i)} onPointerDown={() => pick(i)}>
              {a.name}.
            </span>
          </li>
        ))}
      </ul>
      <p className={`${s.indexLine} ${s.swap}`} data-out={on < 0} style={{ top: listTop + 6 * 49 + 24 }}>
        {on >= 0 ? AURAS[on].line : " "}
      </p>
    </div>
  );
}
