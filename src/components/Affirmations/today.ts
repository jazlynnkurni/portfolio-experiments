"use client";

import { createContext, useContext, useSyncExternalStore } from "react";

export { DIRECTIONS, type Direction } from "./directions";

export type Affirmation = { src: string; w: number; h: number; alt: string };

/** the images Jaz handed over, one per day, in the order she gave them */
export const AFFIRMATIONS: Affirmation[] = [
  { src: "/experiments/affirmations/1.jpg", w: 832, h: 1400, alt: "let that shit go" },
  { src: "/experiments/affirmations/2.jpg", w: 1179, h: 1081, alt: "Idk, Idc, Idgaf" },
  { src: "/experiments/affirmations/3.jpg", w: 1200, h: 1345, alt: "my swag comes from my soul" },
  { src: "/experiments/affirmations/4.jpg", w: 736, h: 736, alt: "just vibe twin" },
];

/** the day's index, from local midnight, so it turns over at the reader's midnight */
export function dayIndex() {
  if (typeof window !== "undefined") {
    const q = new URLSearchParams(window.location.search).get("img");
    const n = q ? parseInt(q, 10) : NaN;
    if (n >= 1 && n <= AFFIRMATIONS.length) return n - 1;
  }
  const now = new Date();
  const local = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor(local / 86400000) % AFFIRMATIONS.length;
}

const noop = () => () => {};

/** today's affirmation; ?img=1..4 pins one for review */
export function useToday(): Affirmation {
  const pinned = useContext(Pinned);
  const i = useSyncExternalStore(noop, dayIndex, () => 0);
  return pinned ?? AFFIRMATIONS[i];
}

/** wrap a reveal in this to hand it a chosen image instead of today's */
const Pinned = createContext<Affirmation | null>(null);
export const PinnedAffirmation = Pinned.Provider;

/** a random image from the pool, never the same one twice in a row */
export function shuffleFrom(pool: Affirmation[], last?: Affirmation | null) {
  const options = pool.length > 1 && last ? pool.filter((a) => a.src !== last.src) : pool;
  return options[Math.floor(Math.random() * options.length)];
}

/** fit an image into a box, whole, never cropped */
export function fit(a: Affirmation, maxW: number, maxH: number) {
  const s = Math.min(maxW / a.w, maxH / a.h);
  return { w: Math.round(a.w * s), h: Math.round(a.h * s) };
}

/** her ease-out, the spring-like bezier, as a JS function for rAF tweens */
export function easeOut(t: number) {
  // cubic-bezier(0.2, 0.8, 0.1, 1) solved by Newton on x
  const x1 = 0.2, y1 = 0.8, x2 = 0.1, y2 = 1;
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  let u = t;
  for (let i = 0; i < 6; i++) {
    const x = ((ax * u + bx) * u + cx) * u - t;
    const d = (3 * ax * u + 2 * bx) * u + cx;
    if (Math.abs(d) < 1e-6) break;
    u -= x / d;
  }
  u = Math.min(1, Math.max(0, u));
  return ((ay * u + by) * u + cy) * u;
}

/** tween a number with rAF; returns a cancel */
export function tween(from: number, to: number, ms: number, on: (v: number) => void, done?: () => void, ease = easeOut) {
  let raf = 0;
  const t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / ms);
    on(from + (to - from) * ease(k));
    if (k < 1) raf = requestAnimationFrame(step);
    else done?.();
  };
  raf = requestAnimationFrame(step);
  return () => cancelAnimationFrame(raf);
}

export const reduced = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
