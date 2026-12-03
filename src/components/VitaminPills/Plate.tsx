"use client";

import { useEffect, useId, useMemo, useRef, type ReactNode, type PointerEventHandler } from "react";
import { W, H, PILL_H, PLATE, NEON, PILLS, LINES, RULE } from "./field";
import { makeGrid, stepGrid, makeStream, stepStream, ROWS, FONT, STEP, CHAR_W, BG_FONT, BG_STEP, BG_CHAR_W } from "./ascii";
import { prefersReducedMotion } from "./motion";
import { useStrikes, MAX_STRIKES } from "./strikes";
import s from "./vitamin.module.css";

type Props = {
  pillRefs?: React.RefObject<(SVGGElement | null)[]>;
  shadowRefs?: React.RefObject<(SVGEllipseElement | null)[]>;
  lineRefs?: React.RefObject<(SVGGElement | null)[]>;
  svgRef?: React.RefObject<SVGSVGElement | null>;
  /** drawn above the index, below the pills */
  under?: ReactNode;
  lineOpacity?: number;
  onPointerMove?: PointerEventHandler<SVGSVGElement>;
  onPointerLeave?: PointerEventHandler<SVGSVGElement>;
  interactive?: boolean;
};

const TICK = 0.1; // seconds per ASCII frame, stepped like a terminal

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const colsFor = (w: number) => Math.ceil(w / CHAR_W) + 1;
const phaseOf = (i: number) => (i * 2.399) % (Math.PI * 2);
const BG_ROWS = Math.ceil(H / BG_STEP);
const BG_COLS = Math.ceil(W / BG_CHAR_W) + 1;

/** The cover with only its pills and its index of names. Each pill and line is
    a group the directions move by its transform attribute, from rest at 0.
    Inside every pill a small grid of characters ticks on its own. */
export default function Plate({
  pillRefs,
  shadowRefs,
  lineRefs,
  svgRef,
  under,
  lineOpacity = 1,
  onPointerMove,
  onPointerLeave,
  interactive,
}: Props) {
  const uid = useId().replace(/:/g, "");
  const rows = useRef<(SVGTextElement | null)[][]>(PILLS.map(() => []));
  const bgRows = useRef<(SVGTextElement | null)[]>([]);
  const ownSvg = useRef<SVGSVGElement>(null);
  const svgEl = svgRef ?? ownSvg;
  const bases = useRef<(SVGRectElement | null)[]>([]);
  const knocks = useRef<(SVGGElement | null)[]>([]);
  const bolts = useRef<(SVGRectElement | null)[]>([]);
  useStrikes({ svg: svgEl, bases, knocks, bolts });

  // first frame, the same on server and client
  const first = useMemo(
    () => PILLS.map((p) => makeGrid(p.mode, colsFor(p.w), seeded(p.id * 31 + 7), phaseOf(p.id))),
    [],
  );
  const firstBg = useMemo(() => makeStream(BG_ROWS, BG_COLS, seeded(99)), []);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const grids = first.map((g) => g.map((row) => [...row]));
    const bg = firstBg.map((row) => [...row]);
    let raf = 0;
    let start = 0;
    let tick = 0;
    const loop = (now: number) => {
      if (!start) start = now;
      const due = Math.floor((now - start) / 1000 / TICK);
      if (due > tick) {
        tick = due;
        stepStream(bg, tick, Math.random);
        bg.forEach((row, y) => {
          const el = bgRows.current[y];
          if (el) el.textContent = row.join("");
        });
        PILLS.forEach((p, i) => {
          stepGrid(grids[i], p.mode, tick, phaseOf(p.id), Math.random);
          grids[i].forEach((row, y) => {
            const el = rows.current[i][y];
            if (el) el.textContent = row.join("");
          });
        });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [first, firstBg]);

  return (
    <svg
      ref={svgEl}
      className={interactive ? `${s.plate} ${s.interactive}` : s.plate}
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="Pills of ticking characters scattered over a black field of streaming white characters beside a column of names"
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
    >
      <defs>
        {PILLS.map((p) => (
          <clipPath key={p.id} id={`${uid}c${p.id}`}>
            <rect width={p.w} height={PILL_H} rx={PILL_H / 2} />
          </clipPath>
        ))}
      </defs>

      <rect width={W} height={H} fill={PLATE} />

      <g className={s.ascii} fontSize={BG_FONT} fill="#fff" fillOpacity={0.42}>
        {firstBg.map((row, y) => (
          <text
            key={y}
            ref={(el) => {
              bgRows.current[y] = el;
            }}
            x={-2}
            y={BG_STEP * (y + 0.8)}
          >
            {row.join("")}
          </text>
        ))}
      </g>

      <line
        x1={RULE.x1}
        x2={RULE.x2}
        y1={RULE.y}
        y2={RULE.y}
        stroke={NEON}
        strokeOpacity={0.8}
        strokeWidth={1.4}
        strokeDasharray="1.4 2.6"
      />

      <g fill={NEON} fillOpacity={lineOpacity}>
        {LINES.map((l) => (
          <g
            key={l.id}
            ref={(el) => {
              if (lineRefs?.current) lineRefs.current[l.id] = el;
            }}
          >
            {l.segs.map((sg, k) => (
              <rect key={k} x={sg.x} y={l.y - 1.7} width={sg.w} height={3.4} rx={0.6} />
            ))}
          </g>
        ))}
      </g>

      {/* names that shoot out to strike a pill */}
      <g fill={NEON}>
        {Array.from({ length: MAX_STRIKES }, (_, k) => (
          <rect
            key={k}
            ref={(el) => {
              bolts.current[k] = el;
            }}
            height={3.4}
            rx={0.6}
            opacity={0}
          />
        ))}
      </g>

      {under}

      {PILLS.map((p) => (
        <g
          key={p.id}
          ref={(el) => {
            knocks.current[p.id] = el;
          }}
        >
          {shadowRefs && (
            <ellipse
              ref={(el) => {
                if (shadowRefs.current) shadowRefs.current[p.id] = el;
              }}
              cx={p.x}
              cy={p.y + PILL_H / 2 + 3}
              rx={p.w / 2 - 6}
              ry={4}
              fill="#000"
              opacity={0}
            />
          )}
          <g
            ref={(el) => {
              if (pillRefs?.current) pillRefs.current[p.id] = el;
            }}
          >
            <g transform={`translate(${p.x - p.w / 2} ${p.y - PILL_H / 2})`}>
              <g clipPath={`url(#${uid}c${p.id})`}>
                <rect
                  ref={(el) => {
                    bases.current[p.id] = el;
                  }}
                  width={p.w}
                  height={PILL_H}
                  fill={p.base}
                />
                <g className={s.ascii} fontSize={FONT}>
                  {Array.from({ length: ROWS }, (_, y) => (
                    <text
                      key={y}
                      ref={(el) => {
                        rows.current[p.id][y] = el;
                      }}
                      x={-1}
                      y={(PILL_H - ROWS * STEP) / 2 + STEP * (y + 0.82)}
                      fill={p.inks[y]}
                    >
                      {first[p.id][y].join("")}
                    </text>
                  ))}
                </g>
              </g>
            </g>
          </g>
        </g>
      ))}
    </svg>
  );
}
