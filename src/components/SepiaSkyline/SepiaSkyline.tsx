"use client";

import { useEffect, useRef, useState } from "react";
import { FRAG, VERT } from "./shader";
import { LIGHTS_FRAG } from "./lights";
import { typewriter } from "./font";
import { startCity, type City } from "./sound";
import styles from "./SepiaSkyline.module.css";

const TIME_OFFSET = 40;
const SCENE_SCALE = 0.8; // the window grids and tiny lamps need the pixels
const WATER = 1; // the river moves at one steady pace; there is no control for it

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

// Midtown at night from across the Hudson, every bright light a crafted lens
// disc after fara's San Francisco. Light sets how bright the city burns; the
// city's sound plays underneath once you interact, busier the brighter it is.
const LIGHT_DEFAULT = 1;
const VOLUME_DEFAULT = 0.7;   // where the mix sat before the slider existed

// New York's own clock, wherever the viewer is: the America/New_York zone
// handles EST and EDT. Written like fara's line: "It is 9:05pm in New York."
const nycTime = () =>
  new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", hour12: true })
    .format(new Date())
    .replace(" ", "")
    .toLowerCase();

// how busy the city sounds for a Light setting (0 dim and late, 1 bright and busy)
const busyFor = (l: number) => Math.min(1, 0.3 + 0.35 * l);

export default function SepiaSkyline() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [light, setLight] = useState(LIGHT_DEFAULT);
  const lightRef = useRef(LIGHT_DEFAULT);
  const [volume, setVolume] = useState(VOLUME_DEFAULT);
  const volumeRef = useRef(VOLUME_DEFAULT);
  volumeRef.current = volume;
  lightRef.current = light;

  // the time line: set after mount (so the server render never disagrees with
  // the viewer's clock), then kept in step on each new minute
  const [time, setTime] = useState("");
  useEffect(() => {
    let id = 0;
    const tick = () => {
      setTime(nycTime());
      id = window.setTimeout(tick, 60000 - (Date.now() % 60000) + 50);
    };
    tick();
    return () => window.clearTimeout(id);
  }, []);

  // the city's sound: browsers only allow audio after an interaction, so it
  // starts (and fades in) on a click, tap, key or drag. Every later gesture
  // wakes it again if the browser left it suspended (Safari, a quick tab
  // switch). It fades out when the tab is hidden and back in on return.
  const cityRef = useRef<City | null>(null);
  useEffect(() => {
    let ctx: AudioContext | null = null;
    const gestures = ["pointerdown", "pointerup", "click", "touchend", "keydown"] as const;
    const begin = () => {
      if (!ctx) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        ctx = new AC();
        cityRef.current = startCity(ctx);
        cityRef.current.setBusy(busyFor(lightRef.current));
        cityRef.current.setVolume(volumeRef.current);
      }
      if (ctx.state !== "running" && !document.hidden) cityRef.current?.resume();
    };
    const onVisibility = () => {
      if (!cityRef.current) return;
      if (document.hidden) cityRef.current.pause();
      else cityRef.current.resume();
    };
    gestures.forEach((g) => window.addEventListener(g, begin));
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      gestures.forEach((g) => window.removeEventListener(g, begin));
      document.removeEventListener("visibilitychange", onVisibility);
      cityRef.current?.stop();
      cityRef.current = null;
      const c = ctx;
      if (c) window.setTimeout(() => c.close(), 600);
    };
  }, []);
  // a brighter city sounds busier
  useEffect(() => {
    cityRef.current?.setBusy(busyFor(light));
  }, [light]);
  useEffect(() => {
    cityRef.current?.setVolume(volume);
  }, [volume]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "high-performance" });
    if (!gl) return;
    const sceneProg = link(gl, VERT, FRAG);
    const dotsProg = link(gl, VERT, LIGHTS_FRAG);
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
      light: gl.getUniformLocation(dotsProg, "uLight"),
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
      waterClock += dt * speed * WATER;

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
      gl.uniform1f(s.water, WATER);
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
      gl.uniform1f(d.light, lightEased);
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
  }, []);

  return (
    <div className={styles.full}>
      <div className={styles.frame}>
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          role="img"
          aria-label="Midtown Manhattan at night across the river, the Empire State Building at the centre, every bright light a soft lens disc"
        />
        <p className={`${styles.caption} ${typewriter.className}`} aria-live="off">
          {time ? `It is ${time} in New York.` : "\u00a0"}
        </p>
        <div className={`${styles.controls} ${typewriter.className}`}>
          <label className={styles.row}>
            <span className={styles.label}>Light</span>
            <input className={styles.range} type="range" min={0} max={2} step={0.01} value={light} onChange={(e) => setLight(Number(e.target.value))} />
          </label>
          <label className={styles.row}>
            <span className={styles.label}>Volume</span>
            <input className={styles.range} type="range" min={0} max={1} step={0.01} value={volume} onChange={(e) => setVolume(Number(e.target.value))} />
          </label>
        </div>
      </div>
    </div>
  );
}
