"use client";

import { useRef, useState } from "react";
import CrumpledNote, { paperSize, useViewport } from "./CrumpledNote";
import Shell from "./Shell";
import { reduced, tween, useToday } from "./today";

/**
 * 4 · Crumple. The day arrives as a balled-up page. Drag outward and it
 * smooths under the finger, 1:1; let go past halfway and it finishes flat,
 * short of that it balls back up. A tap smooths it in one go.
 */
export default function Crumple() {
  const aff = useToday();
  const vp = useViewport();
  const [p, setP] = useState(0);
  const pRef = useRef(0);
  const drag = useRef<{ x: number; y: number; p0: number; moved: boolean } | null>(null);
  const stop = useRef<() => void>(() => {});
  const done = p >= 1;

  const set = (v: number) => {
    pRef.current = v;
    setP(v);
  };
  const go = (to: number) => {
    stop.current();
    if (reduced()) return set(to);
    const from = pRef.current;
    stop.current = tween(from, to, 250 + Math.abs(to - from) * 450, set);
  };

  const size = vp.w ? paperSize(aff, Math.min(vp.w - 48, 400), vp.h * 0.64) : null;

  return (
    <Shell
      n={4}
      hint="Drag to smooth it out"
      done={done}
      onAgain={() => go(0)}
    >
      {size && (
        <div
          role="button"
          tabIndex={0}
          aria-label={done ? aff.alt : "Smooth out the note"}
          style={{ touchAction: "none", cursor: done ? "default" : "grab", outline: "none" }}
          onKeyDown={(e) => {
            if (!done && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              set(1);
            }
          }}
          onPointerDown={(e) => {
            if (done) return;
            stop.current();
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, p0: pRef.current, moved: false };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const dist = Math.hypot(e.clientX - d.x, e.clientY - d.y);
            if (dist > 6) d.moved = true;
            set(Math.min(1, d.p0 + dist / 240));
          }}
          onPointerUp={() => {
            const d = drag.current;
            drag.current = null;
            if (!d) return;
            if (!d.moved || pRef.current > 0.45) go(1);
            else go(0);
          }}
          onPointerCancel={() => {
            drag.current = null;
            go(0);
          }}
        >
          <CrumpledNote aff={aff} {...size} p={p} seed={7} />
        </div>
      )}
    </Shell>
  );
}
