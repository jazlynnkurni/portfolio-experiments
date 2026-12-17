"use client";

import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import type { Face } from "../face";

export type ScanProps = {
  faceRef: RefObject<Face>;
  /** lens radius, CSS px */
  R: number;
  /** margin the overlay canvas reaches past the lens on every side */
  M: number;
  live: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  mirrorRef: RefObject<HTMLImageElement | null>;
  /** the clipped element holding the video, inset -PAD around the lens */
  faceElRef: RefObject<HTMLDivElement | null>;
  onDone: () => void;
  onCancel: () => void;
  /** false while mounted early, hidden, so the heavy setup is done before the
   *  scan shows; its clock waits at 0 until this turns true */
  armed?: boolean;
};

/** how far the clipped face layer reaches past the lens, for shapes that bulge */
export const PAD = 24;

type Draw = (ctx: CanvasRenderingContext2D, t: number, dt: number) => void;

/** a canvas of size x size CSS px that redraws every frame until unmount */
export function useOverlay(size: number, draw: Draw) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef(draw);
  useLayoutEffect(() => {
    drawRef.current = draw;
  });

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(size * dpr);
    cv.height = Math.round(size * dpr);
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const t0 = performance.now();
    let prev = t0;
    let raf = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      drawRef.current(ctx, (now - t0) / 1000, dt);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [size]);

  return ref;
}

/** fires fn once, however many frames ask */
export function useOnce(fn: () => void) {
  const fired = useRef(false);
  const fnRef = useRef(fn);
  useLayoutEffect(() => {
    fnRef.current = fn;
  });
  return () => {
    if (fired.current) return;
    fired.current = true;
    fnRef.current();
  };
}
