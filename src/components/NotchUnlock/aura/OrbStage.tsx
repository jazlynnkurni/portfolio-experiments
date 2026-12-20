"use client";

// One canvas that draws any number of aura orbs, for the home page directions.
// The same stippled swirl and glass as the aura reader, with the palette as
// uniforms so one program draws all six. Each orb only shades its own square
// (scissor), back to front, blended over the white page.

import { type RefObject, useEffect, useRef } from "react";
import { AURAS, type Palette } from "./auras";
import { COMMON, GLASS, SWIRL } from "./AuraOrb";

export type OrbDraw = {
  /** index into AURAS */
  i: number;
  /** centre and radius in stage CSS px */
  x: number;
  y: number;
  r: number;
  /** contact shadow under it, 0..1 */
  shadow?: number;
  /** 0..1, multiplies the whole orb */
  alpha?: number;
};

const KEYS = Object.keys(AURAS[0].palette) as (keyof Palette)[];

const MAIN = `
uniform vec2 uC;
uniform float uOrbR;
uniform float uShadow;
uniform float uAlpha;
void main(){
  vec2 fc = gl_FragCoord.xy;
  vec2 p = (fc - uC) / uOrbR;
  float r = length(p);
  float sh = shadowAt(p) * uShadow;
  vec4 o = vec4(INK * sh, sh);
  if (r < 1.02) {
    vec3 n = sphereNormal(p, r);
    vec3 g = glassOver(auraInGlass(p, r, n, uTime, fc), p, r, n, 1.0);
    o = mix(o, vec4(g, 1.0), ss(1.0, 1.0 - 1.2/uOrbR, r));
  }
  gl_FragColor = o * uAlpha;
}
`;

const VERT = "attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }";

type Props = {
  orbsRef: RefObject<OrbDraw[]>;
  /** runs before each draw, with seconds since mount; move the orbs here */
  onFrame?: (t: number, dt: number) => void;
  /** stop drawing (the page has moved on to the check) */
  paused?: boolean;
  className?: string;
};

export default function OrbStage({ orbsRef, onFrame, paused, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef(onFrame);
  const pausedRef = useRef(paused);
  useEffect(() => {
    frameRef.current = onFrame;
    pausedRef.current = paused;
  }, [onFrame, paused]);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const gl = cv.getContext("webgl", { antialias: false, alpha: true, premultipliedAlpha: true });
    if (!gl) return;
    const uniforms = KEYS.map((k) => `uniform vec3 ${k};`).join("\n");
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn("[orb-stage]", gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, COMMON + uniforms + SWIRL + GLASS + MAIN));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.SCISSOR_TEST);
    const U: Record<string, WebGLUniformLocation | null> = {};
    const u = (n: string) => (n in U ? U[n] : (U[n] = gl.getUniformLocation(prog, n)));
    // the palettes as flat rgb, once
    const pal = AURAS.map((a) =>
      KEYS.map((k) => {
        const n = parseInt(a.palette[k].slice(1), 16);
        return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
      }),
    );

    let size = "";
    let raf = 0;
    const t0 = performance.now();
    let prev = t0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      if (pausedRef.current) return;
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      if (!w || !h) return;
      const t = (now - t0) / 1000;
      frameRef.current?.(t, dt);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const key = `${w}x${h}@${dpr}`;
      if (key !== size) {
        size = key;
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
        gl.viewport(0, 0, cv.width, cv.height);
      }
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.uniform2f(u("uRes"), cv.width, cv.height);
      gl.uniform1f(u("uDpr"), dpr);
      for (const o of orbsRef.current ?? []) {
        if (o.r <= 0 || (o.alpha ?? 1) <= 0) continue;
        const R = o.r * dpr;
        const cx = o.x * dpr;
        const cy = (h - o.y) * dpr;
        const ext = 1.32 * R;
        const x0 = Math.max(0, Math.floor(cx - ext));
        const y0 = Math.max(0, Math.floor(cy - ext));
        const x1 = Math.min(cv.width, Math.ceil(cx + ext));
        const y1 = Math.min(cv.height, Math.ceil(cy + ext));
        if (x1 <= x0 || y1 <= y0) continue;
        gl.scissor(x0, y0, x1 - x0, y1 - y0);
        KEYS.forEach((k, j) => {
          const c = pal[o.i][j];
          gl.uniform3f(u(k), c[0], c[1], c[2]);
        });
        gl.uniform1f(u("uTime"), 20 + t + o.i * 7.3);
        gl.uniform1f(u("uR"), R);
        gl.uniform2f(u("uC"), cx, cy);
        gl.uniform1f(u("uOrbR"), R);
        gl.uniform1f(u("uShadow"), o.shadow ?? 1);
        gl.uniform1f(u("uAlpha"), o.alpha ?? 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [orbsRef]);

  return <canvas ref={ref} className={className} aria-hidden />;
}
