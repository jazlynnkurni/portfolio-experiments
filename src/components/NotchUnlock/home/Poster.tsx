"use client";

// Home 1, Poster: one big orb over the headline, like the "Orb." poster on
// Cosmos. A click-through deck of the six auras: press the orb or the arrows
// (or the arrow keys) and the orb dips and comes back in the next colour.

import { useCallback, useEffect, useRef, useState } from "react";
import { AURAS } from "../aura/auras";
import OrbStage, { type OrbDraw } from "../aura/OrbStage";
import { ease } from "../motion";
import s from "./home.module.css";
import type { HomeProps } from "./index";

const SWAP_MS = 420;

export default function Poster({ show, w, h, cx }: HomeProps) {
  const r = Math.round(Math.max(80, Math.min(150, Math.min(w, h) * 0.17)));
  const oy = Math.round(Math.max(48 + r + 24, h * 0.34));
  const headTop = oy + r + 32;
  const [i, setI] = useState(0);
  const [textOut, setTextOut] = useState(false);
  const orbs = useRef<OrbDraw[]>([{ i: 0, x: cx, y: oy, r }]);
  const swap = useRef({ start: -1, from: 0, to: 0 });

  const go = useCallback((dir: number) => {
    const sw = swap.current;
    if (sw.start >= 0) return;
    sw.start = performance.now();
    sw.to = (sw.from + dir + AURAS.length) % AURAS.length;
    setTextOut(true);
    window.setTimeout(() => {
      setI(sw.to);
      setTextOut(false);
    }, SWAP_MS / 2);
  }, []);

  useEffect(() => {
    if (!show) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, show]);

  const onFrame = useCallback(
    (t: number) => {
      const sw = swap.current;
      let k = 1;
      let idx = sw.from;
      if (sw.start >= 0) {
        const p = Math.min(1, (performance.now() - sw.start) / SWAP_MS);
        // dips to 88% on the way out, swaps colour at the bottom, eases back
        k = p < 0.5 ? 1 - 0.12 * ease(p * 2) : 0.88 + 0.12 * ease((p - 0.5) * 2);
        idx = p < 0.5 ? sw.from : sw.to;
        if (p >= 1) {
          sw.start = -1;
          sw.from = sw.to;
        }
      }
      orbs.current[0] = { i: idx, x: cx, y: oy + 4 * Math.sin(t * 0.8), r: r * k };
    },
    [cx, oy, r],
  );

  const a = AURAS[i];
  return (
    <div className={s.layer} data-show={show}>
      <OrbStage orbsRef={orbs} onFrame={onFrame} paused={!show} className={s.canvas} />
      <button
        type="button"
        className={s.orbHit}
        style={{ left: cx - r, top: oy - r, width: 2 * r, height: 2 * r }}
        aria-label="Next aura"
        onClick={() => go(1)}
      />
      <h1 className={s.head} style={{ top: headTop }}>
        you need a vibe check real quick.
      </h1>
      <div className={s.deckText} style={{ top: headTop + 152 }}>
        <p className={s.deckName}>
          <button type="button" className={s.chev} aria-label="Previous aura" onClick={() => go(-1)}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
              <path d="M10 3.5L5.5 8l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <span className={s.swap} data-out={textOut}>
            {a.name}.
          </span>
          <button type="button" className={s.chev} aria-label="Next aura" onClick={() => go(1)}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
              <path d="M6 3.5L10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </p>
        <p className={`${s.deckLine} ${s.swap}`} data-out={textOut}>
          {a.line}
        </p>
      </div>
    </div>
  );
}
