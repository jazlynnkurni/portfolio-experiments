"use client";

// 1 · Follow the dot. A plum dot waits on the rim; point your nose at it and
// the ticks under your gaze bloom into gold petals. A full ring unlocks.

import { useRef } from "react";
import { clamp01, ease, GOLD, INK, PLUM, wrapAngle } from "../motion";
import { type ScanProps, useOnce, useOverlay } from "./shared";
import s from "../notch.module.css";

const N = 40;
const STEP = (Math.PI * 2) / N;
const angleOf = (i: number) => -Math.PI / 2 + i * STEP;

export default function FollowDot({ faceRef, R, M, onDone }: ScanProps) {
  const S = 2 * (R + M);
  const C = R + M;
  const RING = R + 16;
  const st = useRef({ filled: new Float64Array(N).fill(-1), dotA: -Math.PI / 2, done: -1 });
  const finish = useOnce(onDone);

  const ref = useOverlay(S, (ctx, t, dt) => {
    const face = faceRef.current;
    const z = st.current;
    ctx.clearRect(0, 0, S, S);

    let head: number | null = null;
    const mag = Math.hypot(face.turn.x, face.turn.y);
    if (face.present && mag > 0.07) {
      head = Math.atan2(face.turn.y, face.turn.x);
      for (let i = 0; i < N; i++) {
        if (z.filled[i] < 0 && Math.abs(wrapAngle(angleOf(i) - head)) < STEP * 1.6) z.filled[i] = t;
      }
    }

    // the dot glides to the unfilled tick nearest to where you are looking
    const from = head ?? z.dotA;
    let best = -1;
    let bd = Infinity;
    for (let i = 0; i < N; i++) {
      if (z.filled[i] >= 0) continue;
      const d = Math.abs(wrapAngle(angleOf(i) - from));
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    if (best >= 0) z.dotA += wrapAngle(angleOf(best) - z.dotA) * Math.min(1, dt * 5);

    for (let i = 0; i < N; i++) {
      const a = angleOf(i);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      if (z.filled[i] < 0) {
        ctx.strokeStyle = INK;
        ctx.globalAlpha = 0.3;
        ctx.lineWidth = 1.5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(C + ca * (RING - 4), C + sa * (RING - 4));
        ctx.lineTo(C + ca * (RING + 4), C + sa * (RING + 4));
        ctx.stroke();
      } else {
        const k = ease(clamp01((t - z.filled[i]) / 0.4));
        const sc = 0.25 + 0.75 * k;
        ctx.globalAlpha = k;
        ctx.fillStyle = GOLD;
        ctx.beginPath();
        ctx.ellipse(C + ca * (RING + 2), C + sa * (RING + 2), 8 * sc, 3.2 * sc, a, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (best >= 0) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = PLUM;
      ctx.beginPath();
      ctx.arc(C + Math.cos(z.dotA) * (RING + 2), C + Math.sin(z.dotA) * (RING + 2), 5, 0, Math.PI * 2);
      ctx.fill();
    } else if (z.done < 0) {
      z.done = t;
    }
    ctx.globalAlpha = 1;
    if (z.done >= 0 && t - z.done > 0.45) finish();
  });

  return <canvas ref={ref} className={s.overlay} style={{ width: S, height: S }} />;
}
