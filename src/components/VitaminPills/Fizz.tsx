"use client";

import { useRef } from "react";
import Plate from "./Plate";
import { PILLS, LINES, H } from "./field";
import { useLoop, hash } from "./motion";

const SPAN = H + 80; // a pill leaves the top and comes back from below
const LINE_SPEED = 14;
const LINE_SPAN = LINES.length * 9.6;
const FADE = 40;

/** 4 · pills rise at their own speeds, the index rolls up like credits */
export default function Fizz() {
  const pills = useRef<(SVGGElement | null)[]>([]);
  const lines = useRef<(SVGGElement | null)[]>([]);
  useLoop((t) => {
    PILLS.forEach((p, i) => {
      const g = pills.current[i];
      if (!g) return;
      const speed = 14 + hash(i, 7) * 30;
      let y = p.y - speed * t;
      y = ((((y + 40) % SPAN) + SPAN) % SPAN) - 40;
      const sway = 5 * Math.sin(t * (0.6 + hash(i, 8) * 0.6) + hash(i, 9) * 6.28);
      const rot = 3 * Math.sin(t * (0.4 + hash(i, 10) * 0.4) + hash(i, 11) * 6.28);
      g.setAttribute(
        "transform",
        `translate(${sway.toFixed(2)} ${(y - p.y).toFixed(2)}) rotate(${rot.toFixed(2)} ${p.x} ${p.y})`,
      );
    });
    LINES.forEach((l, i) => {
      const g = lines.current[i];
      if (!g) return;
      const top = LINES[0].y;
      let y = l.y - LINE_SPEED * t - top;
      y = ((y % LINE_SPAN) + LINE_SPAN) % LINE_SPAN;
      const abs = y + top;
      const edge = Math.min(abs - top, top + LINE_SPAN - abs);
      g.setAttribute("transform", `translate(0 ${(abs - l.y).toFixed(2)})`);
      g.setAttribute("opacity", Math.min(1, Math.max(0, edge / FADE)).toFixed(3));
    });
  });
  return <Plate pillRefs={pills} lineRefs={lines} />;
}
