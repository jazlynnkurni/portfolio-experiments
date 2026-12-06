"use client";

import { useEffect, useRef, useState } from "react";
import { FRAG, VERT } from "./shader";
import { DOTS_FRAG } from "./dots";
import { typewriter } from "./font";
import styles from "./QuietAfternoon.module.css";

type QuietAfternoonProps = {
  variant?: "full" | "embed";
};

// The cursor leans the sun and nudges the layers; after a pause it drifts
// back to rest while the room keeps breathing on its own clock.
const FOLLOW = 1.6; // per-second follow rate toward the cursor (lower = lazier)
const IDLE_AFTER = 5; // seconds without movement before easing back to rest
const IDLE_RETURN = 0.25; // per-second rate of that return
const TIME_OFFSET = 60; // start mid-afternoon, not at t = 0
const SCENE_SCALE = 0.42; // the scene pass is drawn small; the dot pass rebuilds it

// What the sleeper mumbles when the sun lands on their face, in order.
const LINES = [
  "“it’s already morning?”",
  "“ugh i just wanna sleep”",
  "“go away”",
  "“i wish i wore my sleeping mask”",
];
const TYPE_MS = 62; // per character
const LIGHT_ON = 0.15; // any sun at all wakes them; only Light turned right down keeps them asleep
const LIGHT_OFF = 0.08;

// Where the sun band sits relative to the face, mirroring the band in
// shader.ts. Returns |distance across the band| / band half width.
const FACE = { x: 0.754, y: 0.558 };
function faceInBand(mx: number, t: number) {
  const ax = 0.6 + mx * 0.08 + 0.015 * Math.sin(t * 0.047);
  const ay = 0.6;
  const bx = 1.0 + mx * 0.22 + 0.03 * Math.sin(t * 0.037 + 1.0);
  const by = -0.05;
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const along = Math.min(1, Math.max(0, ((FACE.x - ax) * ux + (FACE.y - ay) * uy) / len));
  const across = (FACE.x - ax) * -uy + (FACE.y - ay) * ux;
  const half = 0.07 + 0.18 * along;
  return Math.abs(across) / half;
}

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

function link(gl: WebGLRenderingContext, vsSrc: string, fsSrc: string) {
  const vs = compile(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return null;
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(prog));
    return null;
  }
  return prog;
}

export default function QuietAfternoon({ variant = "full" }: QuietAfternoonProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // slider values, read by the render loop through refs so it never restarts
  const [light, setLight] = useState(1);
  const [wind, setWind] = useState(1);
  const lightRef = useRef(1);
  const windRef = useRef(1);
  lightRef.current = light;
  windRef.current = wind;

  // dialogue: wakes when the sun sits on the face, types one line, fades when it leaves
  const [awake, setAwake] = useState(false);
  const [lineIdx, setLineIdx] = useState(-1);
  const [typed, setTyped] = useState(0);
  const awakeRef = useRef(false);
  const wakeRef = useRef<(on: boolean) => void>(() => {});
  wakeRef.current = (on: boolean) => {
    if (on === awakeRef.current) return;
    awakeRef.current = on;
    setAwake(on);
    if (on) {
      setLineIdx((i) => (i + 1) % LINES.length);
      setTyped(0);
    }
  };
  const line = lineIdx >= 0 ? LINES[lineIdx] : "";
  useEffect(() => {
    if (!awake || typed >= line.length) return;
    const ch = line[typed - 1];
    const pause = ch === "?" || ch === "," ? 220 : 0;
    const id = window.setTimeout(() => setTyped((n) => n + 1), TYPE_MS + pause);
    return () => window.clearTimeout(id);
  }, [awake, typed, line]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "high-performance" });
    if (!gl) return;

    const sceneProg = link(gl, VERT, FRAG);
    const dotsProg = link(gl, VERT, DOTS_FRAG);
    if (!sceneProg || !dotsProg) return;

    // one triangle covering the viewport, shared by both passes
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const bindQuad = (prog: WebGLProgram) => {
      const aPos = gl.getAttribLocation(prog, "aPos");
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    };

    const s = {
      res: gl.getUniformLocation(sceneProg, "uRes"),
      time: gl.getUniformLocation(sceneProg, "uTime"),
      mouse: gl.getUniformLocation(sceneProg, "uMouse"),
      detail: gl.getUniformLocation(sceneProg, "uDetail"),
      light: gl.getUniformLocation(sceneProg, "uLight"),
      wind: gl.getUniformLocation(sceneProg, "uWind"),
      windT: gl.getUniformLocation(sceneProg, "uWindT"),
    };
    const d = {
      scene: gl.getUniformLocation(dotsProg, "uScene"),
      res: gl.getUniformLocation(dotsProg, "uRes"),
      time: gl.getUniformLocation(dotsProg, "uTime"),
      dpr: gl.getUniformLocation(dotsProg, "uDpr"),
      paper: gl.getUniformLocation(dotsProg, "uPaper"),
    };

    // offscreen target for the scene pass, linear filtering gives the haze
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    let sceneW = 1;
    let sceneH = 1;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const speed = reduce ? 0.35 : 1;

    // render scale adapts down if frames run long
    const maxScale = variant === "embed" ? 1 : 1.25;
    let scale = Math.min(window.devicePixelRatio || 1, maxScale);
    const minScale = 0.6;

    const resize = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      sceneW = Math.max(1, Math.round(canvas.width * SCENE_SCALE));
      sceneH = Math.max(1, Math.round(canvas.height * SCENE_SCALE));
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, sceneW, sceneH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const target = { x: 0, y: 0 };
    const eased = { x: 0, y: 0 };
    let lastMove = -Infinity;
    let clock = TIME_OFFSET;
    let windClock = TIME_OFFSET; // advances at the wind's pace, so changing it never jumps
    let windEased = windRef.current;
    let lightEased = lightRef.current;

    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      // the painting is smaller than the page now, so clamp what lies outside it
      target.x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
      target.y = Math.max(-1, Math.min(1, -(((e.clientY - r.top) / r.height) * 2 - 1)));
      lastMove = performance.now() / 1000;
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    let raf = 0;
    let prev = performance.now() / 1000;
    let slowFrames = 0;

    const frame = () => {
      const now = performance.now() / 1000;
      const dt = Math.min(now - prev, 0.1); // a hidden tab never causes a jump
      prev = now;
      clock += dt * speed;
      const sk = 1 - Math.exp(-4 * dt); // sliders settle in about a quarter second
      windEased += (windRef.current - windEased) * sk;
      lightEased += (lightRef.current - lightEased) * sk;
      windClock += dt * speed * (0.25 + 1.0 * windEased);

      if (now - lastMove > IDLE_AFTER) {
        const k = 1 - Math.exp(-IDLE_RETURN * dt);
        target.x += (0 - target.x) * k;
        target.y += (0 - target.y) * k;
      }
      const f = 1 - Math.exp(-FOLLOW * dt);
      eased.x += (target.x - eased.x) * f;
      eased.y += (target.y - eased.y) * f;

      // is the sun on the face? hysteresis so it never flickers at the edge
      const inBand = faceInBand(eased.x, clock);
      if (!awakeRef.current && inBand < 0.9 && lightEased >= LIGHT_ON) wakeRef.current(true);
      else if (awakeRef.current && (inBand > 1.1 || lightEased < LIGHT_OFF)) wakeRef.current(false);

      if (dt > 0.026) slowFrames++;
      else slowFrames = Math.max(0, slowFrames - 1);
      if (slowFrames > 20 && scale > minScale) {
        scale = Math.max(minScale, scale * 0.85);
        slowFrames = 0;
        resize();
      }

      // pass 1: the room, small, into the texture
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, sceneW, sceneH);
      gl.useProgram(sceneProg);
      bindQuad(sceneProg);
      gl.uniform2f(s.res, sceneW, sceneH);
      gl.uniform1f(s.time, clock);
      gl.uniform2f(s.mouse, eased.x, eased.y);
      gl.uniform1f(s.detail, scale * SCENE_SCALE);
      gl.uniform1f(s.light, lightEased);
      gl.uniform1f(s.wind, windEased);
      gl.uniform1f(s.windT, windClock);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // pass 2: rebuilt out of dots, full size
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(dotsProg);
      bindQuad(dotsProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(d.scene, 0);
      gl.uniform2f(d.res, canvas.width, canvas.height);
      gl.uniform1f(d.time, clock);
      gl.uniform1f(d.dpr, scale);
      gl.uniform3f(d.paper, 241 / 255, 240 / 255, 237 / 255); // #f1f0ed
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      gl.deleteProgram(sceneProg);
      gl.deleteProgram(dotsProg);
      gl.deleteBuffer(buf);
      gl.deleteTexture(tex);
      gl.deleteFramebuffer(fbo);
    };
  }, [variant]);

  return (
    <div className={variant === "embed" ? styles.embed : styles.full}>
      <div className={styles.frame}>
        <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
        <p
          className={`${styles.dialogue} ${typewriter.className}`}
          data-on={awake ? "true" : "false"}
          aria-live="polite"
        >
          {line.slice(0, typed).split("").map((c, i) => (
            <span key={`${lineIdx}-${i}`} className={styles.ch}>
              {c}
            </span>
          ))}
          <span className={styles.caret} data-typing={awake && typed < line.length ? "true" : "false"} />
        </p>
        {variant === "full" && (
          <div className={`${styles.controls} ${typewriter.className}`}>
            <label className={styles.row}>
              <span className={styles.label}>Light</span>
              <input
                className={styles.range}
                type="range"
                min={0}
                max={2}
                step={0.01}
                value={light}
                onChange={(e) => setLight(Number(e.target.value))}
              />
            </label>
            <label className={styles.row}>
              <span className={styles.label}>Wind</span>
              <input
                className={styles.range}
                type="range"
                min={0}
                max={2}
                step={0.01}
                value={wind}
                onChange={(e) => setWind(Number(e.target.value))}
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
