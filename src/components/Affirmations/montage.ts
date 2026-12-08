/*
 * Stipple montage, WebGL2, no framework. Each image becomes a riso-style
 * stipple: a dense field of small saturated dots over a blurred colour base
 * of large soft discs, dissolving at the frame edge into the ground. A scene
 * holds still. Then it lets go in patches, one after another, each dot
 * dropping and fading, while the next scene's dots fall in from above and
 * settle. clear() drops everything and arrives nothing.
 */

const DOT_S = 1.35; // each dot's own fall, seconds
const SPREAD_S = 1.9; // patches letting go one after another
const NEXT_AT_S = 1.1; // the next scene starts arriving this far into the last one leaving
const SPAN = DOT_S + SPREAD_S + 0.2;

const VS = `#version 300 es
in vec2 aHome;
in vec3 aCol;
in float aSize;
in float aDelay;
in vec2 aRand;
in float aSoft;
uniform vec2 uRes;
uniform float uT;
uniform float uMode;
uniform float uDur;
uniform float uDpr;
out vec3 vCol;
out float vA;
out float vSoft;
void main() {
  float t = clamp((uT - aDelay) / uDur, 0.0, 1.0);
  vec2 p = aHome;
  float a = 1.0;
  if (uMode < 0.5) {
    float e = 1.0 - pow(1.0 - t, 3.0);
    vec2 start = aHome + vec2(aRand.x * 90.0, -uRes.y * 0.6 - (aRand.y * 0.5 + 0.5) * 220.0);
    p = mix(start, aHome, e);
    a = smoothstep(0.0, 0.45, t);
  } else if (uMode < 1.5) {
    float f = t * t;
    p = aHome + vec2(aRand.x * 70.0 * t, uRes.y * 0.75 * f + (aRand.y * 0.5 + 0.5) * 30.0 * t);
    a = 1.0 - smoothstep(0.2, 1.0, t);
  }
  vec2 clip = (uRes * 0.5 + p) / uRes * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  gl_PointSize = aSize * uDpr;
  vCol = aCol;
  vA = a;
  vSoft = aSoft;
}`;

const FS = `#version 300 es
precision mediump float;
in vec3 vCol;
in float vA;
in float vSoft;
out vec4 o;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = dot(q, q);
  if (r > 1.0) discard;
  float edge = vSoft > 0.5 ? exp(-r * 2.6) * 0.22 : (1.0 - smoothstep(0.5, 1.0, r)) * 0.95;
  float alpha = vA * edge;
  o = vec4(vCol * alpha, alpha);
}`;

const ATTR: [string, number][] = [
  ["aHome", 2],
  ["aCol", 3],
  ["aSize", 1],
  ["aDelay", 1],
  ["aRand", 2],
  ["aSoft", 1],
];
const STRIDE = ATTR.reduce((s, a) => s + a[1], 0);

function rng(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** smooth value noise, so neighbouring dots share a patch and let go together */
function makeNoise(seed: number) {
  const r = rng(seed);
  const N = 64;
  const g = new Float32Array(N * N).map(() => r());
  const at = (x: number, y: number) => g[(((y % N) + N) % N) * N + (((x % N) + N) % N)];
  const sm = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = sm(x - xi);
    const fy = sm(y - yi);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

type Scene = { vao: WebGLVertexArrayObject; buf: WebGLBuffer; count: number };
type Live = { i: number; mode: 0 | 1 | 2; t0: number; gone?: boolean };

export type MontageOptions = {
  start: number;
  /** "cover": each scene fills the whole page, edge to edge. "contain": framed and whole, dissolving at its edges */
  fit?: "cover" | "contain";
  holdMs?: number;
  /** after every scene has landed once */
  onPass?: () => void;
  /** when clear() is about 80% through, so what comes next lands before the ground sits empty */
  onNearlyClear?: () => void;
  /** after clear() has dropped the last dot */
  onCleared?: () => void;
  /** the scene now on screen, for an aria label */
  onScene?: (i: number) => void;
};

export function createMontage(canvas: HTMLCanvasElement, images: HTMLImageElement[], opts: MontageOptions) {
  const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, antialias: false, alpha: true });
  if (!gl) throw new Error("webgl2 unavailable");
  const holdMs = opts.holdMs ?? 5200;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  gl.useProgram(prog);
  const U = Object.fromEntries(["uRes", "uT", "uMode", "uDur", "uDpr"].map((n) => [n, gl.getUniformLocation(prog, n)]));
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const dpr = () => Math.min(2, window.devicePixelRatio || 1);
  const size = () => {
    canvas.width = Math.round(canvas.clientWidth * dpr());
    canvas.height = Math.round(canvas.clientHeight * dpr());
    gl.viewport(0, 0, canvas.width, canvas.height);
  };

  function build(img: HTMLImageElement, index: number): Scene {
    const vw = canvas.clientWidth;
    const vh = canvas.clientHeight;
    const cover = opts.fit === "cover";
    let w: number;
    let h: number;
    const c = document.createElement("canvas");
    if (cover) {
      // the page is the frame: crop the image to fill it, centred
      w = Math.round(vw);
      h = Math.round(vh);
      c.width = w;
      c.height = h;
      const k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      const sw = w / k;
      const sh = h / k;
      c.getContext("2d", { willReadFrequently: true })!.drawImage(
        img,
        (img.naturalWidth - sw) / 2,
        (img.naturalHeight - sh) / 2,
        sw,
        sh,
        0,
        0,
        w,
        h,
      );
    } else {
      const s = Math.min(Math.min(vw * 0.86, 920) / img.naturalWidth, (vh * 0.8) / img.naturalHeight);
      w = Math.round(img.naturalWidth * s);
      h = Math.round(img.naturalHeight * s);
      c.width = w;
      c.height = h;
      c.getContext("2d", { willReadFrequently: true })!.drawImage(img, 0, 0, w, h);
    }
    const px = c.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
    const r = rng(1000 + index * 7919);
    const patch = makeNoise(77 + index);
    // keep the dot count near a quarter million whatever the size
    const step = Math.max(1.6, Math.sqrt((w * h) / 240000));
    const dot = step / 1.6;
    const fade = cover ? 0 : Math.min(w, h) * 0.18;
    const out: number[] = [];

    const sample = (x: number, y: number) => {
      const xi = Math.min(w - 1, Math.max(0, Math.round(x)));
      const yi = Math.min(h - 1, Math.max(0, Math.round(y)));
      const i = (yi * w + xi) * 4;
      return [px[i] / 255, px[i + 1] / 255, px[i + 2] / 255];
    };
    const riso = (col: number[]) => {
      const l = 0.2126 * col[0] + 0.7152 * col[1] + 0.0722 * col[2];
      const sat = 1.6;
      return { l, c: col.map((v) => Math.min(1, Math.max(0, l + (v - l) * sat))) };
    };
    const delayAt = (x: number, y: number) => {
      const n = patch(x / 110, y / 110) * 0.75 + patch(x / 38 + 9, y / 38 + 3) * 0.25;
      return Math.min(1, Math.max(0, (n - 0.2) / 0.6)) * SPREAD_S + r() * 0.18;
    };
    const edgeAt = (x: number, y: number) => (fade ? Math.min(1, Math.max(0, Math.min(x, y, w - x, h - y) / fade)) : 1);

    // the blurred colour base: large soft discs, drawn first
    const nSoft = Math.round((w * h) / (420 * dot * dot));
    for (let k = 0; k < nSoft; k++) {
      const x = r() * w;
      const y = r() * h;
      const e = edgeAt(x, y);
      if (r() > e) continue;
      const { c: col } = riso(sample(x, y));
      out.push(x - w / 2, y - h / 2, col[0], col[1], col[2], (22 + r() * 30) * dot, delayAt(x, y), r() * 2 - 1, r() * 2 - 1, 1);
    }
    // the stipple on top
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const jx = x + (r() - 0.5) * step * 1.7;
        const jy = y + (r() - 0.5) * step * 1.7;
        const { l, c: col } = riso(sample(jx, jy));
        const e = edgeAt(jx, jy);
        const ink = 1 - l;
        const keep = (0.5 + 0.5 * Math.pow(ink, 0.8)) * (0.12 + 0.88 * e * e);
        if (r() > keep) continue;
        const spread = (1 - e) * (1 - e) * 34;
        out.push(
          jx - w / 2 + (r() - 0.5) * spread,
          jy - h / 2 + (r() - 0.5) * spread,
          col[0],
          col[1],
          col[2],
          (1.0 + r() * 0.8 + ink * 0.6) * dot,
          delayAt(jx, jy),
          r() * 2 - 1,
          r() * 2 - 1,
          0,
        );
      }
    }

    const data = new Float32Array(out);
    const vao = gl!.createVertexArray()!;
    gl!.bindVertexArray(vao);
    const buf = gl!.createBuffer()!;
    gl!.bindBuffer(gl!.ARRAY_BUFFER, buf);
    gl!.bufferData(gl!.ARRAY_BUFFER, data, gl!.STATIC_DRAW);
    let off = 0;
    for (const [name, n] of ATTR) {
      const loc = gl!.getAttribLocation(prog, name);
      gl!.enableVertexAttribArray(loc);
      gl!.vertexAttribPointer(loc, n, gl!.FLOAT, false, STRIDE * 4, off * 4);
      off += n;
    }
    gl!.bindVertexArray(null);
    return { vao, buf, count: data.length / STRIDE };
  }

  let scenes: Scene[] = [];
  let live: Live[] = [];
  let current = opts.start % images.length;
  let raf = 0;
  let hold = 0;
  let landed = 0;
  let passed = false;
  let clearing = false;
  let clearAt = 0;
  let nearly = false;
  let dead = false;

  const draw = (now: number) => {
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(U.uRes, canvas.clientWidth, canvas.clientHeight);
    gl.uniform1f(U.uDur, DOT_S);
    gl.uniform1f(U.uDpr, dpr());
    for (const l of live) {
      const sc = scenes[l.i];
      gl.uniform1f(U.uMode, l.mode);
      gl.uniform1f(U.uT, (now - l.t0) / 1000);
      gl.bindVertexArray(sc.vao);
      gl.drawArrays(gl.POINTS, 0, sc.count);
    }
    gl.bindVertexArray(null);
  };

  const tick = (now: number) => {
    if (dead) return;
    for (const l of live) {
      if ((now - l.t0) / 1000 >= SPAN) {
        if (l.mode === 0) {
          l.mode = 2;
          landed++;
          opts.onScene?.(l.i);
        } else if (l.mode === 1) l.gone = true;
      }
    }
    live = live.filter((l) => !l.gone);
    if (clearing && !nearly && (now - clearAt) / 1000 >= SPAN * 0.8) {
      nearly = true;
      opts.onNearlyClear?.();
    }
    draw(now);
    if (live.some((l) => l.mode !== 2)) {
      raf = requestAnimationFrame(tick);
      return;
    }
    // all still: no frames until the next change
    raf = 0;
    if (clearing) {
      if (!nearly) {
        nearly = true;
        opts.onNearlyClear?.();
      }
      opts.onCleared?.();
      return;
    }
    if (!passed && landed >= images.length) {
      passed = true;
      opts.onPass?.();
    }
    window.clearTimeout(hold);
    hold = window.setTimeout(next, holdMs);
  };

  const run = () => {
    if (!raf) raf = requestAnimationFrame(tick);
  };

  function next() {
    if (clearing || live.some((l) => l.mode !== 2)) return;
    window.clearTimeout(hold);
    const now = performance.now();
    const from = current;
    current = (current + 1) % images.length;
    if (reduce) {
      live = [{ i: current, mode: 0, t0: now - SPAN * 1000 }];
      return run();
    }
    for (const l of live) if (l.i === from) Object.assign(l, { mode: 1, t0: now });
    live.push({ i: current, mode: 0, t0: now + NEXT_AT_S * 1000 });
    run();
  }

  function clear() {
    clearing = true;
    window.clearTimeout(hold);
    const now = performance.now();
    clearAt = now;
    // a scene not yet arriving never comes; the rest let go from where they are
    live = live.filter((l) => l.t0 <= now);
    for (const l of live) Object.assign(l, { mode: 1, t0: now });
    if (reduce) live = [];
    run();
  }

  const rebuild = () => {
    size();
    for (const sc of scenes) gl.deleteBuffer(sc.buf);
    scenes = images.map((im, k) => build(im, k));
    draw(performance.now());
  };

  size();
  scenes = images.map((im, k) => build(im, k));
  live.push({ i: current, mode: reduce ? 2 : 0, t0: performance.now() - (reduce ? SPAN * 1000 : 0) });
  run();

  return {
    next,
    clear,
    rebuild,
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(hold);
      for (const sc of scenes) gl.deleteBuffer(sc.buf);
    },
  };
}
