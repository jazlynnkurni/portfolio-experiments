"use client";

import { useMemo, useRef } from "react";
import Plate from "./Plate";
import { PILLS, LINES, NEON } from "./field";
import { useLoop, easeOut, clamp01 } from "./motion";

const STEP = 0.07; // seconds the reader spends on a plain name
const DWELL = 1.6; // seconds on a name that has a pill
const DRAW = 0.35;
const LET_GO = 0.3;

/** 2 · a reader runs down the index; a named pill is pointed at and lifts */
export default function RollCall() {
  const pills = useRef<(SVGGElement | null)[]>([]);
  const shadows = useRef<(SVGEllipseElement | null)[]>([]);
  const lines = useRef<(SVGGElement | null)[]>([]);
  const thread = useRef<SVGLineElement>(null);

  // pair pills to names top to bottom, spread over the index
  const { pairOf, schedule, total } = useMemo(() => {
    const byY = [...PILLS].sort((a, b) => a.y - b.y);
    const pairOf = new Map<number, number>();
    byY.forEach((p, k) => {
      const li = Math.round(4 + (k * (LINES.length - 9)) / (byY.length - 1));
      pairOf.set(li, p.id);
    });
    const schedule: { line: number; start: number; dur: number }[] = [];
    let t = 0;
    LINES.forEach((l) => {
      const dur = pairOf.has(l.id) ? DWELL : STEP;
      schedule.push({ line: l.id, start: t, dur });
      t += dur;
    });
    return { pairOf, schedule, total: t + 0.8 };
  }, []);

  useLoop((time) => {
    const t = time % total;
    const cur = schedule.find((e) => t >= e.start && t < e.start + e.dur);
    LINES.forEach((l, i) => {
      const g = lines.current[i];
      if (g) g.setAttribute("opacity", cur && cur.line === l.id ? "1" : "0.5");
    });
    let lifted = -1;
    let lift = 0;
    let draw = 0;
    if (cur && pairOf.has(cur.line)) {
      const local = t - cur.start;
      lifted = pairOf.get(cur.line)!;
      const out = clamp01((cur.dur - local) / LET_GO);
      draw = easeOut(clamp01(local / DRAW)) * out;
      lift = easeOut(clamp01((local - DRAW * 0.6) / DRAW)) * out;
    }
    PILLS.forEach((p, i) => {
      const g = pills.current[i];
      const sh = shadows.current[i];
      const l = i === lifted ? lift : 0;
      if (g) g.setAttribute("transform", `translate(0 ${(-6 * l).toFixed(2)})`);
      if (sh) sh.setAttribute("opacity", (0.18 * l).toFixed(3));
    });
    const th = thread.current;
    if (th) {
      if (lifted >= 0 && cur) {
        const line = LINES[cur.line];
        const p = PILLS[lifted];
        const x1 = line.right - line.width - 6;
        const y1 = line.y;
        const x2 = p.x + p.w / 2 + 6;
        const y2 = p.y - 6 * lift;
        th.setAttribute("x1", x1.toFixed(1));
        th.setAttribute("y1", y1.toFixed(1));
        th.setAttribute("x2", (x1 + (x2 - x1) * draw).toFixed(1));
        th.setAttribute("y2", (y1 + (y2 - y1) * draw).toFixed(1));
        th.setAttribute("opacity", draw > 0.01 ? "1" : "0");
      } else th.setAttribute("opacity", "0");
    }
  });

  return (
    <Plate
      pillRefs={pills}
      shadowRefs={shadows}
      lineRefs={lines}
      lineOpacity={1}
      under={<line ref={thread} stroke={NEON} strokeWidth={1} opacity={0} />}
    />
  );
}
