"use client";

// 5 · Jelly jar. Your face sits in the lens like liquid in a jar. The surface
// follows your head roll on a loose spring, so a tilt sloshes. Keep it level
// and still for a beat and the jar fills to the brim and locks on.

import { useRef } from "react";
import { clamp01, ease, PAPER } from "../motion";
import { type ScanProps, useOnce, useOverlay } from "./shared";
import s from "../notch.module.css";

export default function JellyJar({ faceRef, R, M, onDone }: ScanProps) {
  const S = 2 * (R + M);
  const C = R + M;
  const st = useRef({ ang: 14, vel: 0, amp: 0.03, level: 0, lockAt: -1 });
  const finish = useOnce(onDone);

  const ref = useOverlay(S, (ctx, t, dt) => {
    const face = faceRef.current;
    const z = st.current;
    const target = face.present ? face.roll : 0;
    const acc = (target - z.ang) * 55 - z.vel * 4.2;
    z.vel += acc * dt;
    z.ang += z.vel * dt;
    z.amp = z.amp * Math.exp(-dt * 1.6) + Math.min(0.03, Math.abs(z.vel) * 0.00012);

    const still = face.present && Math.abs(face.roll) < 3.5 && Math.abs(z.vel) < 10 && z.amp < 0.02;
    z.level = still ? z.level + dt : 0;
    if (z.level > 1 && z.lockAt < 0) z.lockAt = t;

    const rise = z.lockAt >= 0 ? ease(clamp01((t - z.lockAt) / 0.5)) : 0;
    const fill = 0.7 + 0.32 * rise;
    const tilt = Math.tan((z.ang * Math.PI) / 180) * (1 - rise);
    const y0 = C + R - 2 * R * fill;
    const surf = (x: number) => y0 + tilt * (x - C) + z.amp * R * Math.sin(x * 0.045 + t * 6) * (1 - rise);

    ctx.clearRect(0, 0, S, S);
    ctx.save();
    ctx.beginPath();
    ctx.arc(C, C, R, 0, Math.PI * 2);
    ctx.clip();

    // the empty glass above the surface
    ctx.fillStyle = PAPER;
    ctx.globalAlpha = 0.84;
    ctx.beginPath();
    ctx.moveTo(C - R, C - R - 2);
    for (let x = C - R; x <= C + R; x += 4) ctx.lineTo(x, surf(x));
    ctx.lineTo(C + R, C - R - 2);
    ctx.closePath();
    ctx.fill();

    // the meniscus, a white hairline
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let x = C - R; x <= C + R; x += 4) {
      if (x === C - R) ctx.moveTo(x, surf(x));
      else ctx.lineTo(x, surf(x));
    }
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = 1;

    if (z.lockAt >= 0 && t - z.lockAt > 0.8) finish();
  });

  return <canvas ref={ref} className={s.overlay} style={{ width: S, height: S }} />;
}
