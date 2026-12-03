"use client";

import { useMemo, useRef } from "react";
import Plate from "./Plate";
import { PILLS, PILL_H } from "./field";
import { useLoop, easeOut, clamp01 } from "./motion";

const COLS = 5;
const COL_W = 104;
const ROW_H = 62;
const CX = 352; // centre of the grid, clear of the index
const CY = 520;

const REST = 1.4; // scattered, still
const GO = 1.0; // each pill's travel
const SPREAD = 0.5; // stagger across all pills
const HOLD = 2.2; // packed, still
const CYCLE = REST + GO + SPREAD + HOLD + GO + SPREAD;

/** 3 · the scatter packs into a blister grid, rests, and spills back */
export default function Blister() {
  const pills = useRef<(SVGGElement | null)[]>([]);
  const wells = useRef<SVGGElement>(null);

  const { slots, rows, order } = useMemo(() => {
    const rows = Math.ceil(PILLS.length / COLS);
    // reading order of the scatter fills the grid in reading order, so few paths cross
    const byRow = [...PILLS].sort((a, b) => a.y - b.y);
    const slots = new Map<number, { x: number; y: number }>();
    for (let r = 0; r < rows; r++) {
      const row = byRow.slice(r * COLS, r * COLS + COLS).sort((a, b) => a.x - b.x);
      row.forEach((p, c) => {
        slots.set(p.id, {
          x: CX + (c - (COLS - 1) / 2) * COL_W,
          y: CY + (r - (rows - 1) / 2) * ROW_H,
        });
      });
    }
    const order = new Map(byRow.map((p, k) => [p.id, k / (PILLS.length - 1)]));
    return { slots, rows, order };
  }, []);

  useLoop((time) => {
    const t = time % CYCLE;
    const inAt = REST;
    const outAt = REST + GO + SPREAD + HOLD;
    let packed = 0;
    PILLS.forEach((p, i) => {
      const g = pills.current[i];
      const s = slots.get(p.id)!;
      const k = order.get(p.id)!;
      const pin = easeOut(clamp01((t - inAt - k * SPREAD) / GO));
      const pout = easeOut(clamp01((t - outAt - (1 - k) * SPREAD) / GO));
      const m = pin - pout;
      packed += m;
      if (g) g.setAttribute("transform", `translate(${((s.x - p.x) * m).toFixed(2)} ${((s.y - p.y) * m).toFixed(2)})`);
    });
    if (wells.current) wells.current.setAttribute("opacity", (packed / PILLS.length).toFixed(3));
  });

  const cells = Array.from({ length: rows * COLS }, (_, n) => ({
    x: CX + ((n % COLS) - (COLS - 1) / 2) * COL_W,
    y: CY + (Math.floor(n / COLS) - (rows - 1) / 2) * ROW_H,
  }));

  return (
    <Plate
      pillRefs={pills}
      under={
        <g ref={wells} opacity={0} fill="none" stroke="#fff" strokeOpacity={0.2} strokeWidth={1}>
          {cells.map((c, n) => (
            <rect key={n} x={c.x - 42} y={c.y - PILL_H / 2 - 6} width={84} height={PILL_H + 12} rx={PILL_H / 2 + 6} />
          ))}
        </g>
      }
    />
  );
}
