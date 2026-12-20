"use client";

import { useEffect, useRef } from "react";
import { VERT } from "./common";
import { DOTS_FRAG } from "./dots";
import styles from "./SwimStudies.module.css";

type SwimPanelProps = {
  frag: string;
  light: number;
  water: number;
  label: string;
};

const TIME_OFFSET = 40;
const SCENE_SCALE = 0.8; // the figures' ink lines need the pixels
const WATER_IDLE = 0.2; // the water clock still creeps with the slider at zero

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

// One painting: the scene drawn small into a texture, then rebuilt in dots.
export default function SwimPanel({ frag, light, water, label }: SwimPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lightRef = useRef(light);
  const waterRef = useRef(water);
  lightRef.current = light;
  waterRef.current = water;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "high-performance" });
    if (!gl) return;
    const sceneProg = link(gl, VERT, frag);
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
      water: gl.getUniformLocation(sceneProg, "uWater"),
      waterT: gl.getUniformLocation(sceneProg, "uWaterT"),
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
    let scale = Math.min(window.devicePixelRatio || 1, 1.25);
    const minScale = 0.6;

    const resize = () => {
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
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
    let waterClock = TIME_OFFSET;
    let lightEased = lightRef.current;
    let waterEased = waterRef.current;
    let raf = 0;
    let prev = performance.now() / 1000;
    let slowFrames = 0;

    const frame = () => {
      const now = performance.now() / 1000;
      const dt = Math.min(now - prev, 0.1);
      prev = now;
      clock += dt * speed;
      const k = 1 - Math.exp(-4 * dt);
      lightEased += (lightRef.current - lightEased) * k;
      waterEased += (waterRef.current - waterEased) * k;
      waterClock += dt * speed * (WATER_IDLE + waterEased);

      if (dt > 0.026) slowFrames++;
      else slowFrames = Math.max(0, slowFrames - 1);
      if (slowFrames > 20 && scale > minScale) {
        scale = Math.max(minScale, scale * 0.85);
        slowFrames = 0;
        resize();
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, sceneW, sceneH);
      gl.useProgram(sceneProg);
      bindQuad(sceneProg);
      gl.uniform2f(s.res, sceneW, sceneH);
      gl.uniform1f(s.time, clock);
      gl.uniform1f(s.detail, scale * SCENE_SCALE);
      gl.uniform1f(s.light, lightEased);
      gl.uniform1f(s.water, waterEased);
      gl.uniform1f(s.waterT, waterClock);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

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
  }, [frag]);

  return (
    <div className={styles.frame}>
      <canvas ref={canvasRef} className={styles.canvas} role="img" aria-label={label} />
    </div>
  );
}
