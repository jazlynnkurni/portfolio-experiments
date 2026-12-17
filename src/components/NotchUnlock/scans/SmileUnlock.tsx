"use client";

// 3 · Smile to unlock. The lens waits for a smile, and its bottom edge grins
// with you: the corners lift and spread, the middle dips. Hold the smile to
// unlock. Two quick blinks with a straight face cancel.

import { useEffect, useRef } from "react";
import { type ScanProps, PAD, useOnce, useOverlay } from "./shared";

const POINTS = 120;

function lensPath(R: number, smile: number) {
  const c = R + PAD;
  let d = "";
  for (let i = 0; i <= POINTS; i++) {
    const th = (i / POINTS) * Math.PI * 2;
    let x = Math.cos(th) * R;
    let y = Math.sin(th) * R;
    if (y > 0) {
      const corner = Math.exp(-(((th - 0.62) / 0.42) ** 2)) + Math.exp(-(((th - (Math.PI - 0.62)) / 0.42) ** 2));
      const middle = Math.exp(-(((th - Math.PI / 2) / 0.5) ** 2));
      x += Math.sign(Math.cos(th)) * corner * R * 0.1 * smile;
      y += -corner * R * 0.17 * smile + middle * R * 0.07 * smile;
    }
    d += `${i ? "L" : "M"}${(c + x).toFixed(1)} ${(c + y).toFixed(1)}`;
  }
  return `path('${d}Z')`;
}

export default function SmileUnlock({ faceRef, R, faceElRef, onDone, onCancel }: ScanProps) {
  const st = useRef({ sm: 0, held: 0, closed: false, opens: [] as number[] });
  const finish = useOnce(onDone);
  const cancel = useOnce(onCancel);

  useEffect(() => {
    const el = faceElRef.current;
    return () => {
      if (el) el.style.removeProperty("clip-path");
    };
  }, [faceElRef]);

  const ref = useOverlay(2, (_ctx, t, dt) => {
    const z = st.current;
    const face = faceRef.current;
    const faceEl = faceElRef.current;
    const target = face.present ? face.smile : 0;
    z.sm += (target - z.sm) * Math.min(1, dt * 9);
    faceEl?.style.setProperty("clip-path", lensPath(R, Math.min(1, z.sm * 1.25)));

    const closed = (face.blinkL + face.blinkR) / 2 > 0.55 && face.smile < 0.35;
    if (z.closed && !closed) {
      z.opens = z.opens.filter((o) => t - o < 0.8);
      z.opens.push(t);
      if (z.opens.length >= 2) cancel();
    }
    z.closed = closed;

    z.held = z.sm > 0.6 ? z.held + dt : 0;
    if (z.held > 0.45) finish();
  });

  return <canvas ref={ref} width={2} height={2} style={{ display: "none" }} />;
}
