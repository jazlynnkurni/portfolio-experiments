"use client";

import { useEffect, useRef, useState } from "react";
import { FRAG, VERT } from "./shader";
import { DOTS_FRAG } from "./dots";
import { typewriter } from "./font";
import styles from "./SunThroughLeaves.module.css";

type SunThroughLeavesProps = {
  variant?: "full" | "embed";
};

const TIME_OFFSET = 40;
const SCENE_SCALE = 0.8; // larger than the other pieces: leaves need the pixels to keep their shape

// The wind runs its own clock, advanced at the wind's pace, so dragging the
// slider speeds the leaves up or slows them down without a jump.
const WIND_IDLE = 0.25; // how fast the clock runs with the slider at zero

// What someone lying under the tree thinks as the sun gets stronger, in order.
// Turning Light up past LIGHT_ON types the next line; turning it back down
// backspaces it away, letter by letter.
const LINES = [
  "\u201csoon they\u2019ll turn orange\u201d",
  "\u201cis this what unemployment feels like\u201d",
  "\u201cdamn i wish i could just sit here all day\u201d",
  "\u201ci wonder when the sun will set\u201d",
];
const TYPE_MS = 62; // per character typed
const DELETE_MS = 34; // per character deleted, a little quicker, like holding backspace
const LIGHT_ON = 1.3;
const LIGHT_OFF = 1.15;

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

export default function SunThroughLeaves({ variant = "full" }: SunThroughLeavesProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // slider values, read by the render loop through refs so it never restarts
  const [light, setLight] = useState(1);
  const [wind, setWind] = useState(1);
  const lightRef = useRef(1);
  const windRef = useRef(1);
  lightRef.current = light;
  windRef.current = wind;

  // dialogue: a line types in each time the light is pushed up and backspaces
  // out when it drops. Pushed up again mid-delete, it finishes deleting and
  // then types the next line, so nothing ever jumps.
  const [shown, setShown] = useState(false);
  const [lineIdx, setLineIdx] = useState(-1);
  const [typed, setTyped] = useState(0);
  const [needNext, setNeedNext] = useState(false);
  const shownRef = useRef(false);
  const typedRef = useRef(0);
  typedRef.current = typed;
  const showRef = useRef<(on: boolean) => void>(() => {});
  showRef.current = (on: boolean) => {
    if (on === shownRef.current) return;
    shownRef.current = on;
    setShown(on);
    if (on) {
      if (typedRef.current === 0) setLineIdx((i) => (i + 1) % LINES.length);
      else setNeedNext(true);
    }
  };
  const line = lineIdx >= 0 ? LINES[lineIdx] : "";
  useEffect(() => {
    let id = 0;
    if (shown && needNext) {
      if (typed > 0) id = window.setTimeout(() => setTyped((n) => n - 1), DELETE_MS);
      else {
        setNeedNext(false);
        setLineIdx((i) => (i + 1) % LINES.length);
      }
    } else if (shown) {
      if (typed < line.length) {
        const pause = line[typed - 1] === "," ? 220 : 0;
        id = window.setTimeout(() => setTyped((n) => n + 1), TYPE_MS + pause);
      }
    } else if (typed > 0) {
      id = window.setTimeout(() => setTyped((n) => n - 1), DELETE_MS);
    }
    return () => window.clearTimeout(id);
  }, [shown, typed, line, needNext]);
  const busy = (shown && (needNext || typed < line.length)) || (!shown && typed > 0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "high-performance" });
    if (!gl) return;

    const sceneProg = link(gl, VERT, FRAG);
    const dotsProg = link(gl, VERT, DOTS_FRAG);
    if (!sceneProg || !dotsProg) return;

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

    let clock = TIME_OFFSET;
    let lightEased = lightRef.current;
    let windEased = windRef.current;
    let windClock = TIME_OFFSET;


    let raf = 0;
    let prev = performance.now() / 1000;
    let slowFrames = 0;

    const frame = () => {
      const now = performance.now() / 1000;
      const dt = Math.min(now - prev, 0.1);
      prev = now;
      clock += dt * speed;

      lightEased += (lightRef.current - lightEased) * (1 - Math.exp(-4 * dt));
      if (!shownRef.current && lightEased >= LIGHT_ON) showRef.current(true);
      else if (shownRef.current && lightEased < LIGHT_OFF) showRef.current(false);
      windEased += (windRef.current - windEased) * (1 - Math.exp(-4 * dt));
      windClock += dt * speed * (WIND_IDLE + windEased);

      if (dt > 0.026) slowFrames++;
      else slowFrames = Math.max(0, slowFrames - 1);
      if (slowFrames > 20 && scale > minScale) {
        scale = Math.max(minScale, scale * 0.85);
        slowFrames = 0;
        resize();
      }

      // pass 1: the canopy, small, into the texture
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, sceneW, sceneH);
      gl.useProgram(sceneProg);
      bindQuad(sceneProg);
      gl.uniform2f(s.res, sceneW, sceneH);
      gl.uniform1f(s.time, clock);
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
          data-on={shown || typed > 0 ? "true" : "false"}
          aria-live="polite"
        >
          {line.slice(0, typed).split("").map((c, i) => (
            <span key={`${lineIdx}-${i}`} className={styles.ch}>
              {c}
            </span>
          ))}
          <span className={styles.caret} data-typing={busy ? "true" : "false"} />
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
