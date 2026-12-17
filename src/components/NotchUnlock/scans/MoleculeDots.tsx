"use client";

// 2 · Molecule dots. The lens turns to paper and your face arrives as soft
// dots, each the colour of the camera under its home. They start scattered and
// drift in, centre first, while you hold still.

import { useMemo, useRef } from "react";
import { clamp01, ease, lerp, PAPER } from "../motion";
import { type ScanProps, useOnce, useOverlay } from "./shared";
import s from "../notch.module.css";

const G = 46;

type Dot = { gx: number; gy: number; hx: number; hy: number; sx: number; sy: number; delay: number; ph: number };

export default function MoleculeDots({ faceRef, R, M, live, videoRef, mirrorRef, onDone }: ScanProps) {
  const S = 2 * (R + M);
  const C = R + M;
  const cell = (2 * R) / G;
  const st = useRef({ q: 0, done: -1 });
  const finish = useOnce(onDone);

  const dots = useMemo(() => {
    const out: Dot[] = [];
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let gy = 0; gy < G; gy++) {
      for (let gx = 0; gx < G; gx++) {
        const hx = (gx + 0.5) * cell - R;
        const hy = (gy + 0.5) * cell - R;
        const d = Math.hypot(hx, hy);
        if (d > R - cell * 0.4) continue;
        const rr = R * 0.96 * Math.sqrt(rnd());
        const ra = rnd() * Math.PI * 2;
        out.push({ gx, gy, hx, hy, sx: Math.cos(ra) * rr, sy: Math.sin(ra) * rr, delay: (d / R) * 0.5, ph: rnd() * 6.28 });
      }
    }
    return out;
  }, [R, cell]);

  const src = useMemo(() => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = G;
    c.height = G;
    return c.getContext("2d", { willReadFrequently: true });
  }, []);

  const ref = useOverlay(S, (ctx, t, dt) => {
    const face = faceRef.current;
    const z = st.current;
    if (!src) return;

    // read the camera (or the mirror stand-in) down to one pixel per dot
    const img = live ? videoRef.current : mirrorRef.current;
    const iw = img ? (img instanceof HTMLVideoElement ? img.videoWidth : img.naturalWidth) : 0;
    const ih = img ? (img instanceof HTMLVideoElement ? img.videoHeight : img.naturalHeight) : 0;
    if (img && iw && ih) {
      const m = Math.min(iw, ih);
      src.save();
      if (live) {
        src.translate(G, 0);
        src.scale(-1, 1);
      }
      src.drawImage(img, (iw - m) / 2, (ih - m) / 2, m, m, 0, 0, G, G);
      src.restore();
    }
    const px = src.getImageData(0, 0, G, G).data;

    if (face.present) z.q = Math.min(1, z.q + dt / 2.2);

    ctx.clearRect(0, 0, S, S);
    ctx.globalAlpha = clamp01(t / 0.25);
    ctx.fillStyle = PAPER;
    ctx.beginPath();
    ctx.arc(C, C, R, 0, Math.PI * 2);
    ctx.fill();

    for (const d of dots) {
      const k = ease(clamp01((z.q - d.delay) / 0.5));
      const x = C + lerp(d.sx, d.hx, k) + Math.sin(t * 1.7 + d.ph) * 0.6;
      const y = C + lerp(d.sy, d.hy, k) + Math.cos(t * 1.3 + d.ph) * 0.6;
      const i = (d.gy * G + d.gx) * 4;
      const r = px[i];
      const g = px[i + 1];
      const b = px[i + 2];
      const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.beginPath();
      ctx.arc(x, y, cell * lerp(0.3, 0.26 + 0.26 * (1 - l), k), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (z.q >= 1 && z.done < 0) z.done = t;
    if (z.done >= 0 && t - z.done > 0.4) finish();
  });

  return <canvas ref={ref} className={s.overlay} style={{ width: S, height: S }} />;
}
