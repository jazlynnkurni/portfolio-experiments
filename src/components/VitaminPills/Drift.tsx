"use client";

import { useRef } from "react";
import Plate from "./Plate";
import { PILLS } from "./field";
import { useLoop, hash } from "./motion";

/** 1 · each pill on its own slow orbit, the index holds still */
export default function Drift() {
  const pills = useRef<(SVGGElement | null)[]>([]);
  useLoop((t) => {
    PILLS.forEach((p, i) => {
      const g = pills.current[i];
      if (!g) return;
      const ax = 4 + hash(i, 1) * 7;
      const ay = 3 + hash(i, 2) * 6;
      const px = 7 + hash(i, 3) * 6;
      const py = 6 + hash(i, 4) * 5;
      const ph = hash(i, 5) * Math.PI * 2;
      const dx = ax * Math.sin((t / px) * Math.PI * 2 + ph);
      const dy = ay * Math.sin((t / py) * Math.PI * 2 + ph * 1.7);
      const rot = 1.6 * Math.sin((t / (px + py)) * Math.PI * 2 + ph);
      g.setAttribute("transform", `translate(${dx.toFixed(2)} ${dy.toFixed(2)}) rotate(${rot.toFixed(2)} ${p.x} ${p.y})`);
    });
  });
  return <Plate pillRefs={pills} />;
}
