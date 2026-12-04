"use client";

import { useEffect, useRef } from "react";
import { FRAG, MAX_BALLS, VERT } from "./shader";
import styles from "./GooHover.module.css";

/*
  GOO HOVER
  ---------
  A hover state read off the iridescent goo reference (black ground, pastel
  metaballs with thermal seams). The motion, beat by beat:

  1. Enter. A head blob swells in under the cursor, 250ms on the ease-out.
  2. Follow. The head chases the pointer with a short lag, so the goo feels
     heavy rather than glued to the cursor.
  3. Trail. Every ~one radius of travel the head drops a bead. Beads swell
     in, hold, then shrink on an ease-in, so the trail stays plump and then
     pinches off fast, like liquid.
  4. Merge. Beads fuse with gooey necks wherever their fields overlap; a
     tint change along the trail shows as a blue or cyan seam, a crossing
     shows as a yellow to red hotspot.
  5. Pinch-off. Each bead lives a different length of time, so the neck
     between two beads can thin and snap while both sides are still alive,
     leaving loose droplets behind.
  6. Satellites. Fast strokes fling small droplets off the side. They
     drift, slow down, and can merge into a pair (the pink and lilac
     doublet in the reference).
  7. Wobble. Every bead drifts a few pixels on its own slow orbit, so the
     outline keeps undulating while the trail is alive.
  8. Leave. The head lets go and dissolves like any other bead. Once the
     last droplet is gone the loop stops and the surface is dead still.
*/

type Variant = "full" | "embed";

type GooHoverProps = {
  variant?: Variant;
  className?: string;
};

type RGB = [number, number, number];

type Bead = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  born: number;
  grow: number;
  hold: number;
  shrink: number;
  rim: number;
  col: RGB;
  phase: number;
  wob: number;
  amp: number;
};

const hex = (h: string): RGB => [
  parseInt(h.slice(1, 3), 16) / 255,
  parseInt(h.slice(3, 5), 16) / 255,
  parseInt(h.slice(5, 7), 16) / 255,
];

// Tints sampled from the reference, weighted by how much of it they cover.
const PALETTE: { c: RGB; w: number }[] = [
  { c: hex("#f4b6e2"), w: 3 }, // pale pink
  { c: hex("#e6e0ff"), w: 3 }, // lilac white
  { c: hex("#b8a2f2"), w: 2 }, // lavender
  { c: hex("#9fb3ff"), w: 1.5 }, // periwinkle
  { c: hex("#f25cb8"), w: 1 }, // hot pink
  { c: hex("#faf6ff"), w: 1 }, // white
];
const PALETTE_TOTAL = PALETTE.reduce((a, p) => a + p.w, 0);

function pickTint(avoid?: RGB): RGB {
  for (let tries = 0; tries < 4; tries++) {
    let n = Math.random() * PALETTE_TOTAL;
    for (const p of PALETTE) {
      n -= p.w;
      if (n <= 0) {
        if (p.c !== avoid) return p.c;
        break;
      }
    }
  }
  return PALETTE[0].c;
}

// Jaz's ease-out, cubic-bezier(0.2, 0.8, 0.1, 1).
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const e = sx(t) - x;
      const d = dx(t);
      if (Math.abs(e) < 1e-5 || Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    return sy(Math.min(1, Math.max(0, t)));
  };
}
const easeOut = bezier(0.2, 0.8, 0.1, 1);
const easeInCubic = (t: number) => t * t * t;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

function beadRadius(b: Bead, now: number) {
  const age = now - b.born;
  if (age < b.grow) return b.r * (0.3 + 0.7 * easeOut(age / b.grow));
  const k = (age - b.grow - b.hold) / b.shrink;
  if (k <= 0) return b.r;
  return k >= 1 ? 0 : b.r * (1 - easeInCubic(k));
}

const alive = (b: Bead, now: number) => now - b.born < b.grow + b.hold + b.shrink;

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(s));
    return null;
  }
  return s;
}

export default function GooHover({ variant = "full", className }: GooHoverProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, antialias: false, alpha: true });
    if (!gl) return;

    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(prog));
      return;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, "u_res");
    const uPx = gl.getUniformLocation(prog, "u_px");
    const uCount = gl.getUniformLocation(prog, "u_count");
    const uB = gl.getUniformLocation(prog, "u_b");
    const uC = gl.getUniformLocation(prog, "u_c");
    const bData = new Float32Array(MAX_BALLS * 4);
    const cData = new Float32Array(MAX_BALLS * 3);

    const embed = variant === "embed";
    const R = embed ? 30 : 46; // bead radius, css px
    const SPACING = R * 1.4;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let w = 0;
    let h = 0;
    let px = 1;
    const resize = () => {
      const rect = stage.getBoundingClientRect();
      w = rect.width;
      h = rect.height;
      // The reference is soft, so render under device resolution.
      px = Math.min(window.devicePixelRatio || 1, 2) * 0.8;
      canvas.width = Math.max(1, Math.round(w * px));
      canvas.height = Math.max(1, Math.round(h * px));
      gl.viewport(0, 0, canvas.width, canvas.height);
      draw(performance.now() / 1000);
    };

    const beads: Bead[] = [];
    const head = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      on: false,
      scaleFrom: 0,
      scaleTo: 0,
      scaleAt: 0,
      col: [...PALETTE[0].c] as RGB,
      target: PALETTE[0].c,
    };
    const pointer = { x: 0, y: 0 };
    const lastDrop = { x: 0, y: 0 };
    let raf = 0;
    let last = 0;

    const headScale = (now: number) => {
      const k = Math.min(1, (now - head.scaleAt) / 0.25);
      return head.scaleFrom + (head.scaleTo - head.scaleFrom) * easeOut(k);
    };

    const drop = (x: number, y: number, now: number, speed: number, dirx: number, diry: number) => {
      const col = head.target;
      beads.push({
        x,
        y,
        vx: head.vx * 0.08 + rand(-18, 18),
        vy: head.vy * 0.08 + rand(-18, 18),
        r: R * rand(0.55, 1.35),
        born: now,
        grow: 0.26,
        hold: rand(0.3, 0.95),
        shrink: rand(0.85, 1.7),
        rim: Math.random() < 0.3 ? rand(0.6, 1) : 0,
        col,
        phase: rand(0, Math.PI * 2),
        wob: rand(1.6, 2.8),
        amp: R * rand(0.06, 0.14),
      });
      // Fast strokes fling a satellite droplet off one side.
      if (speed > 520 && Math.random() < 0.16) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const nx = -diry * side;
        const ny = dirx * side;
        const sr = R * rand(0.32, 0.5);
        beads.push({
          x: x + nx * R * 1.4,
          y: y + ny * R * 1.4,
          vx: nx * rand(50, 95) + head.vx * 0.05,
          vy: ny * rand(50, 95) + head.vy * 0.05,
          r: sr,
          born: now,
          grow: 0.2,
          hold: rand(0.5, 1.2),
          shrink: rand(0.6, 1.1),
          rim: Math.random() < 0.35 ? 1 : 0,
          col: pickTint(col),
          phase: rand(0, Math.PI * 2),
          wob: rand(2, 3.2),
          amp: sr * 0.1,
        });
      }
      // Tint changes every bead or two, so seams show along the trail.
      if (Math.random() < 0.6) head.target = pickTint(col);
      while (beads.length > MAX_BALLS - 1) beads.shift();
    };

    function draw(now: number) {
      let n = 0;
      const hs = headScale(now);
      if (hs > 0.001) {
        bData.set([head.x, head.y, R * 1.15 * hs, 0], 0);
        cData.set(head.col, 0);
        n = 1;
      }
      for (let i = beads.length - 1; i >= 0 && n < MAX_BALLS; i--) {
        const b = beads[i];
        const r = beadRadius(b, now);
        if (r <= 0.01) continue;
        const age = now - b.born;
        bData[n * 4] = b.x + b.amp * Math.sin(b.wob * age + b.phase);
        bData[n * 4 + 1] = b.y + b.amp * Math.cos(b.wob * 0.8 * age + b.phase * 1.3);
        bData[n * 4 + 2] = r;
        bData[n * 4 + 3] = b.rim;
        cData.set(b.col, n * 3);
        n++;
      }
      gl!.clearColor(0, 0, 0, 0);
      gl!.clear(gl!.COLOR_BUFFER_BIT);
      if (n === 0) return;
      gl!.uniform2f(uRes, w, h);
      gl!.uniform1f(uPx, px);
      gl!.uniform1i(uCount, n);
      gl!.uniform4fv(uB, bData);
      gl!.uniform3fv(uC, cData);
      gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    }

    const frame = (t: number) => {
      const now = t / 1000;
      const dt = Math.min(0.05, last ? now - last : 1 / 60);
      last = now;

      // Head chases the pointer with a short, heavy lag.
      const px0 = head.x;
      const py0 = head.y;
      const k = 1 - Math.exp(-dt * 22);
      head.x += (pointer.x - head.x) * k;
      head.y += (pointer.y - head.y) * k;
      head.vx = (head.x - px0) / dt;
      head.vy = (head.y - py0) / dt;
      const ck = 1 - Math.exp(-dt * 10);
      for (let i = 0; i < 3; i++) head.col[i] += (head.target[i] - head.col[i]) * ck;

      // Drop a bead every SPACING of travel.
      if (head.on && !reduce) {
        const speed = Math.hypot(head.vx, head.vy);
        let dx = head.x - lastDrop.x;
        let dy = head.y - lastDrop.y;
        let dist = Math.hypot(dx, dy);
        while (dist >= SPACING) {
          const ux = dx / dist;
          const uy = dy / dist;
          lastDrop.x += ux * SPACING;
          lastDrop.y += uy * SPACING;
          drop(lastDrop.x, lastDrop.y, now, speed, ux, uy);
          dx = head.x - lastDrop.x;
          dy = head.y - lastDrop.y;
          dist = Math.hypot(dx, dy);
        }
      }

      const damp = Math.exp(-dt * 2.4);
      for (const b of beads) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.vx *= damp;
        b.vy *= damp;
      }
      for (let i = beads.length - 1; i >= 0; i--) if (!alive(beads[i], now)) beads.splice(i, 1);

      draw(now);

      const settled =
        Math.abs(pointer.x - head.x) < 0.1 &&
        Math.abs(pointer.y - head.y) < 0.1 &&
        now - head.scaleAt > 0.25;
      if (beads.length === 0 && settled) {
        raf = 0;
        last = 0;
        return;
      }
      raf = requestAnimationFrame(frame);
    };

    const wake = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };

    const local = (e: PointerEvent) => {
      const rect = stage.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
    };

    const onEnter = (e: PointerEvent) => {
      local(e);
      const now = performance.now() / 1000;
      head.x = pointer.x;
      head.y = pointer.y;
      head.vx = 0;
      head.vy = 0;
      lastDrop.x = pointer.x;
      lastDrop.y = pointer.y;
      head.target = pickTint();
      head.col = [...head.target] as RGB;
      head.scaleFrom = headScale(now);
      head.scaleTo = 1;
      head.scaleAt = now;
      head.on = true;
      wake();
    };

    const onMove = (e: PointerEvent) => {
      if (!head.on) onEnter(e);
      local(e);
      wake();
    };

    const onLeave = () => {
      const now = performance.now() / 1000;
      const hs = headScale(now);
      head.on = false;
      head.scaleFrom = 0;
      head.scaleTo = 0;
      head.scaleAt = now - 1;
      // The head lets go and dissolves like a bead.
      if (hs > 0.01) {
        beads.push({
          x: head.x,
          y: head.y,
          vx: head.vx * 0.1,
          vy: head.vy * 0.1,
          r: R * 1.15 * hs,
          born: now,
          grow: 0,
          hold: reduce ? 0 : 0.08,
          shrink: reduce ? 0.2 : 0.75,
          rim: 0,
          col: [...head.col] as RGB,
          phase: 0,
          wob: 0,
          amp: 0,
        });
        while (beads.length > MAX_BALLS - 1) beads.shift();
      }
      wake();
    };

    const ro = new ResizeObserver(resize);
    ro.observe(stage);
    resize();

    stage.addEventListener("pointerenter", onEnter);
    stage.addEventListener("pointermove", onMove);
    stage.addEventListener("pointerleave", onLeave);
    stage.addEventListener("pointercancel", onLeave);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      stage.removeEventListener("pointerenter", onEnter);
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerleave", onLeave);
      stage.removeEventListener("pointercancel", onLeave);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteBuffer(buf);
    };
  }, [variant]);

  return (
    <div
      ref={stageRef}
      className={[styles.stage, variant === "embed" ? styles.embed : styles.full, className]
        .filter(Boolean)
        .join(" ")}
    >
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
    </div>
  );
}
