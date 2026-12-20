"use client";

import { useEffect, useRef, useState } from "react";
import { DOTS_FRAG } from "./dots";
import { FLOWER_FRAG, SCENE_VERT } from "./flower";
import { FRAG, MAX_BLOOMS, MAX_SHAPES, VERT } from "./shader";
import styles from "./FrostGlass.module.css";

/*
  FROST GLASS
  -----------
  Liquid glass controls on a white page, beside one frozen daisy from her
  reference photo. The daisy is a shader in the Quiet afternoon and Open
  hydrant style: painted small, rebuilt out of soft jostling dots with
  bokeh and grain, feathered into the white. The glass refracts whatever
  sits behind it, the daisy included where they overlap; the bottom edges of
  the bigger pieces hang icicles and the top edges carry rime.

  Three passes, one context:
  1. flower.ts paints the daisy small into a texture (once per size).
  2. dots.ts rebuilds it out of dots inside the flower's frame, white
     everywhere else, into a full-page texture (every frame, the dots drift).
  3. shader.ts draws the glass over that ground onto the screen.

  Touch. Pressing any glass grows frost from the finger: a crystalline
  bloom that spreads fast, then slows. Dragging paints a trail of it. On
  release the frost holds for a moment and melts back inward.

  The controls drive the material: Clear, Frosted or Snow glass, rime on or
  off, how cold it is (icicle length and rime depth), and Thaw, which melts
  every bloom at once.
*/

type Variant = "full" | "embed";

type FrostGlassProps = {
  variant?: Variant;
  className?: string;
};

type Bloom = { x: number; y: number; t0: number; tRel: number; pointer: number };
type Targets = { base: number; rime: number; cold: number };

const MATERIALS = ["Clear", "Frosted", "Snow"] as const;
const BLOOM_STRIDE = 26;
const SCENE_SCALE = 0.42; // the daisy is painted small; the dot pass rebuilds it
const PAPER: [number, number, number] = [1, 1, 1];

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(s));
    gl.deleteShader(s);
    return null;
  }
  return s;
}

function link(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string) {
  const vs = compile(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return null;
  const p = gl.createProgram();
  if (!p) return null;
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.bindAttribLocation(p, 0, "aPos");
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(p));
    return null;
  }
  return p;
}

function target(gl: WebGL2RenderingContext) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer();
  const size = (w: number, h: number) => {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };
  return { tex, fbo, size };
}

export default function FrostGlass({ variant = "full", className }: FrostGlassProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const thawRef = useRef<() => void>(() => {});
  const [material, setMaterial] = useState(0);
  const [rime, setRime] = useState(true);
  const [cold, setCold] = useState(0.6);

  const targets = useRef<Targets>({ base: 0, rime: 1, cold: 0.6 });

  useEffect(() => {
    targets.current = { base: material, rime: rime ? 1 : 0, cold };
  }, [material, rime, cold]);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const frameEl = frameRef.current;
    if (!stage || !canvas || !frameEl) return;

    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
    if (!gl) {
      stage.dataset.nogl = "1";
      return;
    }
    const flowerProg = link(gl, SCENE_VERT, FLOWER_FRAG);
    const dotsProg = link(gl, SCENE_VERT, DOTS_FRAG);
    const glassProg = link(gl, VERT, FRAG);
    if (!flowerProg || !dotsProg || !glassProg) {
      stage.dataset.nogl = "1";
      return;
    }

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const fu = { res: gl.getUniformLocation(flowerProg, "uRes") };
    const D = (n: string) => gl.getUniformLocation(dotsProg, n);
    const du = { scene: D("uScene"), res: D("uRes"), frame: D("uFrame"), time: D("uTime"), dpr: D("uDpr"), paper: D("uPaper") };
    const U = (n: string) => gl.getUniformLocation(glassProg, n);
    const u = {
      bg: U("uBg"),
      res: U("uRes"),
      dpr: U("uDpr"),
      size: U("uSize"),
      count: U("uCount"),
      rect: U("uRect"),
      meta: U("uMeta"),
      cold: U("uCold"),
      rime: U("uRime"),
      base: U("uBase"),
      bloomCount: U("uBloomCount"),
      bloom: U("uBloom"),
      time: U("uTime"),
    };

    const scene = target(gl);
    const ground = target(gl);

    const rects = new Float32Array(MAX_SHAPES * 4);
    const metas = new Float32Array(MAX_SHAPES * 4);
    const bloomData = new Float32Array(MAX_BLOOMS * 4);
    const tints = new WeakMap<Element, number>();
    let blooms: Bloom[] = [];
    const strokes = new Map<number, { x: number; y: number }>();
    const cur: Targets = { ...targets.current };

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const speed = reduce ? 0.35 : 1;

    let W = 1;
    let H = 1;
    let sceneW = 1;
    let sceneH = 1;
    // the flower's frame in device px, GL origin
    const frame = { x: 0, y: 0, w: 1, h: 1 };

    const resize = () => {
      const r = stage.getBoundingClientRect();
      W = Math.max(1, r.width);
      H = Math.max(1, r.height);
      let pr = Math.min(window.devicePixelRatio || 1, 2);
      const budget = 4.2e6;
      if (W * H * pr * pr > budget) pr = Math.sqrt(budget / (W * H));
      canvas.width = Math.max(1, Math.round(W * pr));
      canvas.height = Math.max(1, Math.round(H * pr));
      const k = canvas.width / W;

      const f = frameEl.getBoundingClientRect();
      frame.x = Math.round((f.left - r.left) * k);
      frame.y = Math.round((r.bottom - f.bottom) * k);
      frame.w = Math.max(1, Math.round(f.width * k));
      frame.h = Math.max(1, Math.round(f.height * k));

      sceneW = Math.max(1, Math.round(frame.w * SCENE_SCALE));
      sceneH = Math.max(1, Math.round(frame.h * SCENE_SCALE));
      scene.size(sceneW, sceneH);
      ground.size(canvas.width, canvas.height);

      // pass 1, once per size: the daisy, small
      gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo);
      gl.viewport(0, 0, sceneW, sceneH);
      gl.useProgram(flowerProg);
      gl.uniform2f(fu.res, sceneW, sceneH);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    };
    resize();

    let resizeTimer = 0;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(resize, 120);
    });
    ro.observe(stage);

    const t0 = performance.now();
    const now = () => (performance.now() - t0) / 1000;
    let raf = 0;
    let last = performance.now();
    let clock = 40;

    const render = (ts: number) => {
      const dt = Math.min(0.05, (ts - last) / 1000);
      last = ts;
      clock += dt * speed;
      const t = (ts - t0) / 1000;
      const k = 1 - Math.exp(-dt / 0.065);

      const tg = targets.current;
      (Object.keys(cur) as (keyof Targets)[]).forEach((key) => {
        cur[key] += (tg[key] - cur[key]) * k;
        if (Math.abs(tg[key] - cur[key]) < 0.001) cur[key] = tg[key];
      });

      const s = stage.getBoundingClientRect();
      let n = 0;
      stage.querySelectorAll<HTMLElement>("[data-glass]").forEach((el) => {
        if (n >= MAX_SHAPES) return;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return;
        const rad = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, Math.min(r.width, r.height) / 2);
        const want = parseFloat(el.dataset.tint || "0");
        let tv = tints.get(el) ?? want;
        tv += (want - tv) * k;
        if (Math.abs(want - tv) < 0.001) tv = want;
        tints.set(el, tv);
        rects.set([r.left - s.left, r.top - s.top, r.width, r.height], n * 4);
        metas.set([rad, el.dataset.icicles === "1" ? 1 : 0, n * 7.31 + 1.7, tv], n * 4);
        n++;
      });

      blooms = blooms.filter((b) => !(b.tRel >= 0 && t - b.tRel > 3.7));
      blooms.forEach((b, i) => bloomData.set([b.x, b.y, b.t0, b.tRel], i * 4));

      // pass 2: the daisy in dots, white around it, into the ground texture
      gl.bindFramebuffer(gl.FRAMEBUFFER, ground.fbo);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(dotsProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, scene.tex);
      gl.uniform1i(du.scene, 0);
      gl.uniform2f(du.res, frame.w, frame.h);
      gl.uniform4f(du.frame, frame.x, frame.y, frame.w, frame.h);
      gl.uniform1f(du.time, clock);
      gl.uniform1f(du.dpr, canvas.width / W);
      gl.uniform3f(du.paper, PAPER[0], PAPER[1], PAPER[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // pass 3: the glass over it, to the screen
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(glassProg);
      gl.bindTexture(gl.TEXTURE_2D, ground.tex);
      gl.uniform1i(u.bg, 0);
      gl.uniform2f(u.res, canvas.width, canvas.height);
      gl.uniform1f(u.dpr, canvas.width / W);
      gl.uniform2f(u.size, W, H);
      gl.uniform1i(u.count, n);
      gl.uniform4fv(u.rect, rects);
      gl.uniform4fv(u.meta, metas);
      gl.uniform1f(u.cold, cur.cold);
      gl.uniform1f(u.rime, cur.rime);
      gl.uniform1f(u.base, cur.base);
      gl.uniform1i(u.bloomCount, blooms.length);
      gl.uniform4fv(u.bloom, bloomData);
      gl.uniform1f(u.time, t);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);

    thawRef.current = () => {
      const t = now();
      blooms.forEach((b) => {
        b.tRel = b.tRel < 0 ? t - 0.9 : Math.min(b.tRel, t - 0.9);
      });
    };

    const local = (e: PointerEvent) => {
      const s = stage.getBoundingClientRect();
      return { x: e.clientX - s.left, y: e.clientY - s.top };
    };
    const overGlass = (e: PointerEvent) => document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-glass]");
    const addBloom = (x: number, y: number, pointer: number) => {
      blooms.push({ x, y, t0: now(), tRel: -1, pointer });
      if (blooms.length > MAX_BLOOMS) blooms.shift();
    };

    const onDown = (e: PointerEvent) => {
      if (!overGlass(e)) return;
      const p = local(e);
      strokes.set(e.pointerId, p);
      addBloom(p.x, p.y, e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      const st = strokes.get(e.pointerId);
      if (!st) return;
      const p = local(e);
      if (Math.hypot(p.x - st.x, p.y - st.y) >= BLOOM_STRIDE && overGlass(e)) {
        addBloom(p.x, p.y, e.pointerId);
        st.x = p.x;
        st.y = p.y;
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!strokes.has(e.pointerId)) return;
      const t = now();
      blooms.forEach((b) => {
        if (b.pointer === e.pointerId && b.tRel < 0) b.tRel = t;
      });
      strokes.delete(e.pointerId);
    };

    stage.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(resizeTimer);
      ro.disconnect();
      stage.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      thawRef.current = () => {};
      gl.deleteTexture(scene.tex);
      gl.deleteFramebuffer(scene.fbo);
      gl.deleteTexture(ground.tex);
      gl.deleteFramebuffer(ground.fbo);
      gl.deleteBuffer(buf);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(flowerProg);
      gl.deleteProgram(dotsProg);
      gl.deleteProgram(glassProg);
    };
  }, []);

  const degrees = Math.round(cold * 12);
  const pct = `${cold * 100}%`;

  return (
    <div ref={stageRef} className={[styles.stage, styles[variant], className ?? ""].join(" ")}>
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
      <div ref={frameRef} className={styles.flower} aria-hidden="true" />

      <div className={styles.ui}>
        <div className={styles.column}>
          <section className={`${styles.glass} ${styles.card}`} data-glass data-icicles="1">
            <h1 className={styles.title}>Frozen flowers</h1>
            <p className={styles.lede}>Press the glass and frost grows from your finger, then melts when you let go.</p>
          </section>

          <div className={`${styles.glass} ${styles.seg}`} data-glass data-icicles="1" role="radiogroup" aria-label="Glass">
            <span
              className={styles.segThumb}
              data-glass
              data-tint="0.1"
              style={{ transform: `translateX(${material * 100}%)` }}
              aria-hidden="true"
            />
            {MATERIALS.map((m, i) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={material === i}
                className={styles.segBtn}
                onClick={() => setMaterial(i)}
              >
                {m}
              </button>
            ))}
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={rime}
            className={`${styles.glass} ${styles.row}`}
            data-glass
            data-icicles="1"
            onClick={() => setRime((v) => !v)}
          >
            <span className={styles.rowLabel}>Rime</span>
            <span className={styles.switch} data-glass data-tint={rime ? "0.3" : "0.04"}>
              <span className={styles.knob} data-glass data-tint="0.12" data-on={rime ? "1" : "0"} />
            </span>
          </button>

          <div className={`${styles.glass} ${styles.slider}`} data-glass data-icicles="1">
            <div className={styles.sliderHead}>
              <span>Cold</span>
              <span className={styles.value}>{degrees === 0 ? "0°" : `−${degrees}°`}</span>
            </div>
            <div className={styles.track}>
              <span className={styles.fill} style={{ width: `calc(${pct} - ${cold * 28}px)` }} />
              <span className={styles.rail} style={{ left: `calc(${pct} - ${cold * 28}px + 28px)` }} />
              <span
                className={styles.thumb}
                data-glass
                data-tint="0.12"
                style={{ left: `calc(${pct} - ${cold * 28}px)` }}
              />
              <input
                className={styles.range}
                type="range"
                min={0}
                max={100}
                value={Math.round(cold * 100)}
                aria-label="Cold"
                onChange={(e) => setCold(Number(e.target.value) / 100)}
              />
            </div>
          </div>

          <button
            type="button"
            className={`${styles.glass} ${styles.button}`}
            data-glass
            data-icicles="1"
            onClick={() => thawRef.current()}
          >
            Thaw
          </button>
        </div>
      </div>
    </div>
  );
}
