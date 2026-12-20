"use client";

import { useEffect, useRef } from "react";
import { FRAG, VERT } from "./shader";
import styles from "./CloudSea.module.css";

type CloudSeaProps = {
  variant?: "full" | "embed";
};

// The clip is 480 rows tall; drawing at that height keeps every stripe and
// dot at the clip's own pixel size, whatever the screen.
const ROWS = 480;

// Where the camera can look: hovering at an edge shows this much more of
// the scene that way (fractions of the frame).
const LOOK_X = 0.14;
const LOOK_Y = 0.12;
const FOLLOW = 2.4; // per-second follow rate toward the pointer
const RETURN = 0.8; // per-second drift back to centre once the pointer leaves

// The clip's handheld shake, measured off its frames: one or two pixels
// of drift every twelfth of a second, more up and down than sideways.
const SHAKE_X = 0.0035;
const SHAKE_Y = 0.005;

// Hits in play at once; must match HITS in shader.ts.
const HITS = 6;
const HIT_LIFE = 12; // seconds, until its mist has gone
const HORIZON = 0.7; // must match the shader
const FAR_BASE = HORIZON - 0.08; // a press in the sky bursts from the far water

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function link(gl: WebGLRenderingContext, vs: string, fs: string) {
  const v = compile(gl, gl.VERTEX_SHADER, vs);
  const f = compile(gl, gl.FRAGMENT_SHADER, fs);
  if (!v || !f) return null;
  const p = gl.createProgram();
  if (!p) return null;
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(p));
    return null;
  }
  return p;
}

// smooth, never-repeating wobble from a few incommensurate sines
function shake(t: number, phase: number) {
  return (
    Math.sin(t * 7.3 + phase) * 0.5 +
    Math.sin(t * 13.1 + phase * 2.1) * 0.3 +
    Math.sin(t * 3.7 + phase * 0.7) * 0.4
  ) / 1.2;
}

export default function CloudSea({ variant = "full" }: CloudSeaProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false });
    if (!gl) return;
    const prog = link(gl, VERT, FRAG);
    if (!prog) return;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.useProgram(prog);
    const aPos = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    const uRes = gl.getUniformLocation(prog, "uRes");
    const uTime = gl.getUniformLocation(prog, "uTime");
    const uCam = gl.getUniformLocation(prog, "uCam");
    const uHits = gl.getUniformLocation(prog, "uHits");

    const resize = () => {
      const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
      canvas.height = ROWS;
      canvas.width = Math.max(1, Math.round(ROWS * aspect));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const speed = reduce ? 0.3 : 1;
    const shakeAmt = reduce ? 0 : 1;

    let clock = 0;
    const target = { x: 0, y: 0 };
    const look = { x: 0, y: 0 };
    const cam = { x: 0, y: 0 };
    let inside = false;

    // hits: x, y in world space, start time, seed. Empty slots start far in the past.
    const hits = new Float32Array(HITS * 4);
    for (let i = 0; i < HITS; i++) hits[i * 4 + 2] = -1000;
    let nextSlot = 0;
    let seed = 0;

    const toFrame = (e: PointerEvent) => {
      const r = root.getBoundingClientRect();
      return {
        x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
        y: Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)),
      };
    };

    const onMove = (e: PointerEvent) => {
      const f = toFrame(e);
      target.x = (f.x * 2 - 1) * LOOK_X;
      target.y = (f.y * 2 - 1) * LOOK_Y;
      inside = true;
    };
    const onLeave = () => {
      inside = false;
    };
    const onDown = (e: PointerEvent) => {
      onMove(e);
      const f = toFrame(e);
      // the press point in the world, as the camera sees it right now
      const wx = f.x + cam.x;
      const wy = Math.min(f.y + cam.y, FAR_BASE);
      // reuse the oldest slot
      let slot = nextSlot;
      let oldest = Infinity;
      for (let i = 0; i < HITS; i++) {
        const start = hits[i * 4 + 2];
        if (clock - start > HIT_LIFE) {
          slot = i;
          break;
        }
        if (start < oldest) {
          oldest = start;
          slot = i;
        }
      }
      hits[slot * 4] = wx;
      hits[slot * 4 + 1] = wy;
      hits[slot * 4 + 2] = clock;
      hits[slot * 4 + 3] = (seed++ * 7.13) % 97;
      nextSlot = (slot + 1) % HITS;
    };

    root.addEventListener("pointermove", onMove, { passive: true });
    root.addEventListener("pointerdown", onDown);
    root.addEventListener("pointerleave", onLeave);

    let prev = performance.now() / 1000;
    let raf = 0;

    const frame = () => {
      const now = performance.now() / 1000;
      const dt = Math.min(now - prev, 0.1); // a hidden tab never causes a jump
      prev = now;
      clock += dt * speed;

      // the camera eases toward where the pointer is; once it leaves,
      // it drifts back to the middle
      const goal = inside ? target : { x: 0, y: 0 };
      const k = 1 - Math.exp(-(inside ? FOLLOW : RETURN) * dt);
      look.x += (goal.x - look.x) * k;
      look.y += (goal.y - look.y) * k;
      cam.x = look.x + SHAKE_X * shakeAmt * shake(clock, 0.0);
      cam.y = look.y + SHAKE_Y * shakeAmt * shake(clock, 2.7);

      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, clock);
      gl.uniform2f(uCam, cam.x, cam.y);
      gl.uniform4fv(uHits, hits);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerdown", onDown);
      root.removeEventListener("pointerleave", onLeave);
      gl.deleteProgram(prog);
      gl.deleteBuffer(buf);
    };
  }, []);

  return (
    <div ref={rootRef} className={variant === "embed" ? styles.embed : styles.full}>
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
    </div>
  );
}
