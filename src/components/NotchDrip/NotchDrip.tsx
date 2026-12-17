"use client";

// Notch drip lab: the five ways the notch could let go of the lens, drawn as
// one crisp distance field in WebGL. Hold the notch to drip, press the lens to
// send it back up. Once one is picked it replaces the goo in NotchUnlock.

import { useEffect, useRef, useState } from "react";
import { closeFrame, DRIPS, ease, type Fall, type Frame, type Geo, hangFrame, startFall, stepFall } from "./drips";
import { createDripRenderer } from "./renderer";
import s from "./drip.module.css";

const WALL = "/sandbox-posters/quiet-afternoon.jpg";
const W = 184;
const H = 32;
const SIDE = 120; // canvas reach past the lens on each side

type Mode = "rest" | "hold" | "release" | "fall" | "lens" | "gulp";
type Layout = Geo & { w: number; h: number; cx: number; x0: number; cw: number; ch: number };

export default function NotchDrip({ drip, variant = "full" }: { drip: number; variant?: "full" | "embed" }) {
  const d = DRIPS[drip - 1];
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [mode, setModeState] = useState<Mode>("rest");

  const st = useRef({
    mode: "rest" as Mode,
    k: 0,
    from: 0,
    start: 0,
    fall: null as Fall | null,
    swell: -1,
    dirty: true,
    layout: null as Layout | null,
  });
  const setMode = (m: Mode) => {
    st.current.mode = m;
    st.current.dirty = true;
    setModeState(m);
  };

  // layout
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      const R = Math.round(Math.max(96, Math.min(150, Math.min(w, h) * 0.19)));
      const cyF = Math.round(Math.max(H + 72 + R, h * 0.42));
      const cx = w / 2;
      const cw = Math.min(w, 2 * (R + SIDE));
      const L: Layout = { w, h, cx, H, R, cyF, x0: cx - cw / 2, cw, ch: Math.min(h, cyF + R + SIDE) };
      st.current.layout = L;
      st.current.dirty = true;
      setLayout(L);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // renderer and the one frame loop
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const gl = createDripRenderer(cv);
    if (!gl) return;

    let raf = 0;
    let prev = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const z = st.current;
      const L = z.layout;
      if (!L) return;
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;

      let f: Frame;
      if (z.mode === "hold") {
        z.k = Math.min(1, z.from + (now - z.start) / d.holdMs);
        f = hangFrame(d, z.k, L);
        if (z.k >= 1) {
          z.fall = startFall(d, L);
          z.swell = now;
          setMode("fall");
        }
      } else if (z.mode === "release") {
        const p = Math.min(1, (now - z.start) / 300);
        z.k = z.from * (1 - ease(p));
        f = hangFrame(d, z.k, L);
        if (p >= 1) setMode("rest");
      } else if (z.mode === "fall" && z.fall) {
        // sub-steps keep the springs stable on slow frames
        const n = Math.max(1, Math.ceil(dt / (1 / 120)));
        let out = stepFall(z.fall, d, L, dt / n);
        for (let i = 1; i < n && !out.settled; i++) out = stepFall(z.fall, d, L, dt / n);
        f = out.frame;
        if (out.settled) {
          z.fall = null;
          setMode("lens");
          f = closeFrame(d, 1, L);
        }
      } else if (z.mode === "gulp") {
        const p = Math.min(1, (now - z.start) / 450);
        f = closeFrame(d, 1 - ease(p), L);
        if (p >= 1) setMode("rest");
      } else if (z.mode === "lens") {
        f = closeFrame(d, 1, L);
      } else {
        f = hangFrame(d, 0, L);
      }

      const moving = z.mode === "hold" || z.mode === "release" || z.mode === "fall" || z.mode === "gulp" || z.swell >= 0;
      if (!moving && !z.dirty) return;
      z.dirty = false;

      let sw = 0;
      if (z.swell >= 0) {
        const t = (now - z.swell) / 1000;
        sw = t < 0.12 ? ease(t / 0.12) : 1 - ease((t - 0.12) / 0.32);
        if (t > 0.44) z.swell = -1;
      }
      const half = W / 2 + (z.mode === "hold" ? 5 * z.k : 0) + 4 * sw;

      gl.draw({ frame: f, cx: L.cx, H, half, x0: L.x0, w: L.cw, h: L.ch, gloss: d.gloss });
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [d]);

  const onPillDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    const z = st.current;
    if (z.mode !== "rest" && z.mode !== "release") return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // a synthetic pointer has nothing to capture
    }
    z.from = z.k;
    z.start = performance.now();
    setMode("hold");
  };

  const onPillUp = () => {
    const z = st.current;
    if (z.mode !== "hold") return;
    z.from = z.k;
    z.start = performance.now();
    setMode("release");
  };

  const onLens = () => {
    const z = st.current;
    if (z.mode !== "lens") return;
    z.start = performance.now();
    setMode("gulp");
  };

  return (
    <div ref={stageRef} className={`${s.stage} ${variant === "full" ? s.full : s.embed}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={WALL} alt="" className={s.wall} draggable={false} />
      <div className={s.veil} />
      {/* one canvas for the life of the page, so the GL context stays bound to it */}
      <canvas
        ref={canvasRef}
        className={s.canvas}
        style={layout ? { left: layout.x0, top: 0, width: layout.cw, height: layout.ch } : { width: 0, height: 0 }}
      />
      {layout && (
        <>
          <button
            type="button"
            className={s.pillHit}
            style={{ width: W + 24 }}
            aria-label="Hold the notch"
            onPointerDown={onPillDown}
            onPointerUp={onPillUp}
            onPointerCancel={onPillUp}
          />
          <button
            type="button"
            className={s.lensHit}
            data-on={mode === "lens"}
            style={{ left: layout.cx - layout.R, top: layout.cyF - layout.R, width: 2 * layout.R, height: 2 * layout.R }}
            aria-label="Send it back into the notch"
            onClick={onLens}
          />
          <p className={s.hint} data-show={mode === "rest" || mode === "lens"}>
            {mode === "lens" ? "Press the circle to send it back" : "Press and hold the notch"}
          </p>
        </>
      )}
    </div>
  );
}
