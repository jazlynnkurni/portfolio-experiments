"use client";

import { useEffect, useRef, useState } from "react";
import { useViewport } from "./CrumpledNote";
import Shell from "./Shell";
import { fit, reduced, useToday } from "./today";

/*
 * 5 · Dots. At rest the dots sit still in a seed head, golden-angle spiral,
 * paper on ink. Press and hold: each dot leaves its seat and finds its place
 * in a halftone of the day's image, inner dots first, taking the image's
 * colour as it goes. Let go early and they settle back. Hold to the end and
 * the halftone resolves into the photo, then everything is still.
 */

type Dot = { sx: number; sy: number; tx: number; ty: number; tr: number; col: [number, number, number]; delay: number };

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const FILL_MS = 1700;
const EMPTY_MS = 700;

const smooth = (t: number) => t * t * (3 - 2 * t);

export default function Dots() {
  const aff = useToday();
  const vp = useViewport();
  const canvas = useRef<HTMLCanvasElement>(null);
  const dots = useRef<Dot[]>([]);
  const p = useRef(0);
  const holding = useRef(false);
  const raf = useRef(0);
  const [done, setDone] = useState(false);
  const [photo, setPhoto] = useState(false);

  const box = vp.w ? fit(aff, Math.min(vp.w - 48, 420), vp.h * 0.64) : null;

  const draw = () => {
    const cv = canvas.current;
    if (!cv || !box) return;
    const dpr = window.devicePixelRatio || 1;
    const W = box.w + 96;
    const H = box.h + 96;
    if (cv.width !== W * dpr) {
      cv.width = W * dpr;
      cv.height = H * dpr;
    }
    const g = cv.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.translate(W / 2, H / 2);
    const t = p.current;
    for (const d of dots.current) {
      const k = smooth(Math.min(1, Math.max(0, (t - d.delay) / (1 - 0.45))));
      const x = d.sx + (d.tx - d.sx) * k;
      const y = d.sy + (d.ty - d.sy) * k;
      const r = 1.6 + (d.tr - 1.6) * k;
      const cr = Math.round(250 + (d.col[0] - 250) * k);
      const cg = Math.round(249 + (d.col[1] - 249) * k);
      const cb = Math.round(247 + (d.col[2] - 247) * k);
      g.fillStyle = `rgba(${cr},${cg},${cb},${0.86 + 0.14 * k})`;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  };

  // build the seed head and the halftone targets once the image is in
  useEffect(() => {
    if (!box) return;
    const img = new Image();
    img.src = aff.src;
    let dead = false;
    img.onload = () => {
      if (dead) return;
      const step = Math.max(7, Math.round(Math.min(box.w, box.h) / 46));
      const cols = Math.floor(box.w / step);
      const rows = Math.floor(box.h / step);
      const c = document.createElement("canvas");
      c.width = cols;
      c.height = rows;
      const g = c.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(img, 0, 0, cols, rows);
      const px = g.getImageData(0, 0, cols, rows).data;
      const ox = (box.w - cols * step) / 2 + step / 2 - box.w / 2;
      const oy = (box.h - rows * step) / 2 + step / 2 - box.h / 2;

      const cells: { x: number; y: number; r: number; col: [number, number, number]; d: number }[] = [];
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const i = (y * cols + x) * 4;
          const col: [number, number, number] = [px[i], px[i + 1], px[i + 2]];
          const lum = (0.2126 * col[0] + 0.7152 * col[1] + 0.0722 * col[2]) / 255;
          const cx = ox + x * step;
          const cy = oy + y * step;
          cells.push({ x: cx, y: cy, r: (step / 2) * (0.28 + 0.78 * Math.pow(lum, 0.8)), col, d: Math.hypot(cx, cy) });
        }
      }
      cells.sort((a, b) => a.d - b.d);
      const maxD = cells[cells.length - 1].d || 1;
      const R = Math.min(box.w, box.h) * 0.34;
      const n = cells.length;
      dots.current = cells.map((cell, i) => {
        const rad = R * Math.sqrt((i + 0.5) / n);
        const a = i * GOLDEN;
        return {
          sx: Math.cos(a) * rad,
          sy: Math.sin(a) * rad,
          tx: cell.x,
          ty: cell.y,
          tr: cell.r,
          col: cell.col,
          delay: (cell.d / maxD) * 0.45,
        };
      });
      draw();
    };
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aff.src, box?.w, box?.h]);

  const loop = (last: number) => (now: number) => {
    const dt = now - last;
    const was = p.current;
    if (holding.current) p.current = Math.min(1, was + dt / FILL_MS);
    else p.current = Math.max(0, was - dt / EMPTY_MS);
    draw();
    if (p.current >= 1) {
      holding.current = false;
      setDone(true);
      setPhoto(true);
      return;
    }
    if (holding.current || p.current > 0) raf.current = requestAnimationFrame(loop(now));
  };

  const start = () => {
    if (done) return;
    if (reduced()) {
      p.current = 1;
      draw();
      setDone(true);
      setPhoto(true);
      return;
    }
    holding.current = true;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(loop(performance.now()));
  };
  const end = () => {
    if (!holding.current) return;
    holding.current = false;
  };

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  return (
    <Shell
      n={5}
      dark
      hint="Press and hold"
      done={done}
      onAgain={() => {
        setPhoto(false);
        setDone(false);
        p.current = 0;
        draw();
      }}
    >
      {box && (
        <div
          role="button"
          tabIndex={0}
          aria-label={done ? aff.alt : "Press and hold to gather the dots"}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            start();
          }}
          onPointerUp={end}
          onPointerCancel={end}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
              e.preventDefault();
              start();
            }
          }}
          onKeyUp={end}
          style={{ position: "relative", width: box.w + 96, height: box.h + 96, touchAction: "none", cursor: done ? "default" : "pointer", outline: "none" }}
        >
          <canvas ref={canvas} style={{ position: "absolute", inset: 0, width: box.w + 96, height: box.h + 96 }} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={aff.src}
            alt=""
            draggable={false}
            style={{
              position: "absolute",
              left: 48,
              top: 48,
              width: box.w,
              height: box.h,
              opacity: photo ? 1 : 0,
              filter: photo ? "blur(0px)" : "blur(6px)",
              outline: "1px solid rgba(255,255,255,.1)",
              outlineOffset: -1,
              transition: "opacity 600ms cubic-bezier(0.2, 0.8, 0.1, 1), filter 600ms cubic-bezier(0.2, 0.8, 0.1, 1)",
            }}
          />
        </div>
      )}
    </Shell>
  );
}
