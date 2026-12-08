"use client";

import { useEffect, useRef, useState } from "react";
import { FRAG, VERT } from "./shader";
import { DOTS_FRAG } from "./dots";
import { typewriter } from "./font";
import styles from "./OpenHydrant.module.css";

type OpenHydrantProps = {
  variant?: "full" | "embed";
};

const TIME_OFFSET = 40;
const SCENE_SCALE = 0.42; // the scene pass is drawn small; the dot pass rebuilds it

// How the water responds to the slider. The jet itself follows quickly, the
// mist in the air builds more slowly, and the rainbow, which needs fine spray
// hanging in the sun, feathers in last. Both start from nothing on load, so
// the rainbow slowly refracts into view.
const PRESSURE_RATE = 2.5; // per second
const MIST_RATE = 0.7;
const RAINBOW_RATE = 0.3;

// Her caption, set in brown under the image, one sentence to a line.
const CAPTION = [
  "NYC summer, circa 2026.",
  "Life in all its glory caught my eye.",
  "The laughter that danced through the waters of an open fire hydrant.",
];

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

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

export default function OpenHydrant({ variant = "full" }: OpenHydrantProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // slider values, read by the render loop through refs so it never restarts
  const [light, setLight] = useState(1);
  const [water, setWater] = useState(1);
  const lightRef = useRef(1);
  const waterRef = useRef(1);
  lightRef.current = light;
  waterRef.current = water;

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
      pressure: gl.getUniformLocation(sceneProg, "uPressure"),
      mist: gl.getUniformLocation(sceneProg, "uMist"),
      rainbow: gl.getUniformLocation(sceneProg, "uRainbow"),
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
    let pressure = waterRef.current;
    let mist = 0;
    let rainbow = 0;


    let raf = 0;
    let prev = performance.now() / 1000;
    let slowFrames = 0;

    const frame = () => {
      const now = performance.now() / 1000;
      const dt = Math.min(now - prev, 0.1);
      prev = now;
      clock += dt * speed;

      lightEased += (lightRef.current - lightEased) * (1 - Math.exp(-4 * dt));
      pressure += (waterRef.current - pressure) * (1 - Math.exp(-PRESSURE_RATE * dt));
      mist += (smoothstep(0.35, 1.4, pressure) - mist) * (1 - Math.exp(-MIST_RATE * dt));
      rainbow += (smoothstep(0.5, 1.5, pressure) - rainbow) * (1 - Math.exp(-RAINBOW_RATE * dt));

      if (dt > 0.026) slowFrames++;
      else slowFrames = Math.max(0, slowFrames - 1);
      if (slowFrames > 20 && scale > minScale) {
        scale = Math.max(minScale, scale * 0.85);
        slowFrames = 0;
        resize();
      }

      // pass 1: the street, small, into the texture
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, sceneW, sceneH);
      gl.useProgram(sceneProg);
      bindQuad(sceneProg);
      gl.uniform2f(s.res, sceneW, sceneH);
      gl.uniform1f(s.time, clock);
      gl.uniform1f(s.detail, scale * SCENE_SCALE);
      gl.uniform1f(s.light, lightEased);
      gl.uniform1f(s.pressure, pressure);
      gl.uniform1f(s.mist, mist);
      gl.uniform1f(s.rainbow, rainbow);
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
        <p className={`${styles.caption} ${typewriter.className}`}>
          {CAPTION.map((line) => (
            <span key={line} className={styles.captionLine}>
              {line}
            </span>
          ))}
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
              <span className={styles.label}>Water</span>
              <input
                className={styles.range}
                type="range"
                min={0}
                max={2}
                step={0.01}
                value={water}
                onChange={(e) => setWater(Number(e.target.value))}
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
