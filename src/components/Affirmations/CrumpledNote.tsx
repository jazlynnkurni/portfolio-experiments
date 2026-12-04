"use client";

import { useEffect, useId, useState } from "react";
import type { Affirmation } from "./today";

/** viewport size, for fitting the paper; 0 until mounted */
export function useViewport() {
  const [v, setV] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const on = () => setV({ w: window.innerWidth, h: window.innerHeight });
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return v;
}

/** paper size for an image printed with a paper margin, fitted to a box */
export function paperSize(a: Affirmation, maxW: number, maxH: number) {
  const pad = 0.045;
  const aw = a.w * (1 + 2 * pad);
  const ah = a.h + a.w * 2 * pad;
  const s = Math.min(maxW / aw, maxH / ah);
  const w = Math.round(aw * s);
  const h = Math.round(ah * s);
  return { w, h, pad: Math.round(a.w * pad * s) };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 48 points round the paper's edge, 12 a side, corners exact */
function rectPoints(w: number, h: number) {
  const pts: [number, number][] = [];
  const side = 12;
  for (let i = 0; i < side; i++) pts.push([(w * i) / side, 0]);
  for (let i = 0; i < side; i++) pts.push([w, (h * i) / side]);
  for (let i = 0; i < side; i++) pts.push([w - (w * i) / side, h]);
  for (let i = 0; i < side; i++) pts.push([0, h - (h * i) / side]);
  return pts;
}

/** a lumpy ball outline on the same rays as the edge points */
function blobPoints(w: number, h: number, seed: number) {
  const cx = w / 2;
  const cy = h / 2;
  const R = Math.min(w, h) * 0.5;
  return rectPoints(w, h).map(([x, y], i) => {
    const a = Math.atan2(y - cy, x - cx);
    // a few hard facets, not a smooth circle: paper balls have corners
    const jag = i % 3 === 0 ? 0.06 : i % 3 === 1 ? -0.04 : 0.02;
    const r = R * (0.9 + 0.07 * Math.sin(3 * a + seed) + 0.05 * Math.sin(5 * a + seed * 2) + jag);
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as [number, number];
  });
}

type Props = {
  aff: Affirmation;
  w: number;
  h: number;
  pad: number;
  /** 0 balled up, 1 smoothed flat */
  p: number;
  seed?: number;
};

/**
 * A printed note that goes from a crumpled ball to flat paper. The creases are
 * a ridged noise lit from the top left; the ball is a lumpy outline plus a
 * displacement that relaxes to nothing. Faint creases stay at the end, the way
 * smoothed paper keeps them.
 */
export default function CrumpledNote({ aff, w, h, pad, p, seed = 4 }: Props) {
  const id = useId().replace(/:/g, "");
  const t = Math.min(1, Math.max(0, p));
  const flat = t >= 0.999;

  const rect = rectPoints(w, h);
  const blob = blobPoints(w, h, seed);
  const poly = rect
    .map(([x, y], i) => `${lerp(blob[i][0], x, t).toFixed(1)}px ${lerp(blob[i][1], y, t).toFixed(1)}px`)
    .join(",");

  const ease = 1 - Math.pow(1 - t, 2);
  const scale = lerp(0.36, 1, ease);
  const rot = lerp(-16, 0, ease);
  const disp = Math.pow(1 - t, 1.3) * w * 0.16;
  const crease = lerp(1, 0.2, t);
  const shade = (1 - t) * 0.32;
  // balled up you mostly see blank paper; the print comes out as it opens
  const blank = Math.pow(1 - t, 1.6) * 0.72;

  return (
    <div
      style={{
        width: w,
        height: h,
        filter: `drop-shadow(0 ${lerp(18, 8, t)}px ${lerp(16, 20, t)}px rgba(20,23,27,${lerp(0.22, 0.12, t)}))`,
      }}
    >
      <div
        style={{
          position: "relative",
          width: w,
          height: h,
          transform: `scale(${scale}) rotate(${rot}deg)`,
          clipPath: flat ? "none" : `polygon(${poly})`,
        }}
      >
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ display: "block", overflow: "visible" }} role="img" aria-label={aff.alt}>
          <defs>
            <filter id={`c${id}`} x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
              <feTurbulence type="fractalNoise" baseFrequency={(6.5 / w).toFixed(4)} numOctaves={3} seed={seed} result="n" />
              <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0" result="na" />
              <feComponentTransfer in="na" result="ridge">
                <feFuncA type="table" tableValues="0 1 0 1 0 1 0 1 0" />
              </feComponentTransfer>
              <feDiffuseLighting in="ridge" surfaceScale={3} diffuseConstant={1.32} lightingColor="#ffffff" result="lit">
                <feDistantLight azimuth={225} elevation={49} />
              </feDiffuseLighting>
              <feComponentTransfer in="lit" result="soft">
                <feFuncR type="linear" slope={crease} intercept={1 - crease} />
                <feFuncG type="linear" slope={crease} intercept={1 - crease} />
                <feFuncB type="linear" slope={crease} intercept={1 - crease} />
              </feComponentTransfer>
              <feBlend in="SourceGraphic" in2="soft" mode="multiply" result="creased" />
              <feComposite in="creased" in2="SourceGraphic" operator="in" result="paper" />
              <feTurbulence type="fractalNoise" baseFrequency={(3 / w).toFixed(4)} numOctaves={2} seed={seed + 3} result="d" />
              <feDisplacementMap in="paper" in2="d" scale={disp} xChannelSelector="R" yChannelSelector="G" />
            </filter>
          </defs>
          <g filter={`url(#c${id})`}>
            <rect width={w} height={h} fill="#fbfaf6" />
            <image href={aff.src} x={pad} y={pad} width={w - pad * 2} height={h - pad * 2} preserveAspectRatio="xMidYMid meet" />
            <rect width={w} height={h} fill="#fbfaf6" opacity={blank} />
          </g>
        </svg>
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            opacity: shade,
            mixBlendMode: "multiply",
            background: "radial-gradient(circle at 38% 32%, rgba(20,23,27,0) 28%, rgba(20,23,27,0.55) 78%)",
            pointerEvents: "none",
          }}
        />
      </div>
    </div>
  );
}
