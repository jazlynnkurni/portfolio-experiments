"use client";

// The cover orb: one clear, frosted glass orb with the six auras taking turns
// inside it. The glass is white and transparent, so the page shows through: a
// fine frost, a soft grey rim, a highlight and a bright caustic along the bottom.
// Then each aura arrives as one stroke: it starts at a point near the rim and
// sweeps around in a single curling arm toward the middle, spreading as it
// goes like paint stirred into water, until it fills the orb. It holds, then
// feathers away in fine grain, and the next one comes in from a new angle.
// Same swirl texture and glass as the aura orbs (AuraOrb), palette as
// uniforms, transparent ground.

import { useEffect, useRef } from "react";
import { AURAS, type Palette } from "../aura/auras";
import { COMMON, GLASS, SWIRL } from "../aura/AuraOrb";

const KEYS = Object.keys(AURAS[0].palette) as (keyof Palette)[];

// one aura's turn, in seconds
const GROW = 2.8; // one stroke curls in from the rim and spreads to fill the orb
const HOLD = 1.8;
const FADE = 1.4; // feathers away in grain
const GAP = 0.5; // clear glass between colours
const TURN = GROW + HOLD + FADE + GAP;
const LEAD = 0.9; // clear frost before the first colour

const MAIN = `
uniform float uOrbR;
uniform float uGrow;   // 0..1, eased, how far the stroke has travelled
uniform float uStart;  // where on the rim this colour's stroke begins
uniform float uFade;   // 0..1, how far it has feathered away
void main(){
  vec2 fc = gl_FragCoord.xy;
  vec2 p = (fc - 0.5*uRes) / uOrbR;
  float r = length(p);
  float aa = 1.4 / uOrbR;
  float edge = ss(1.0, 1.0 - aa, r);
  if (edge <= 0.0) { gl_FragColor = vec4(0.0); return; }
  float t = uTime;
  vec3 n = sphereNormal(p, r);

  // the clear glass, premultiplied: a cool frost the page shows through
  float frost = 0.55*snoise(p*vec2(58.0, 20.0) + 3.0) + 0.45*snoise(p*120.0 + 9.0);
  float milk = 0.5 + 0.5*snoise(p*1.4 + vec2(t*0.02, -t*0.015));
  float a = max(0.02, 0.08 + 0.06*milk + 0.09*frost*(0.4 + 0.6*ss(0.3, 1.0, r)));
  // white glass, no tint: a soft neutral grey is all that shows its body
  vec3 c = vec3(0.84);
  vec4 o = vec4(c * a, a);
  float fres = pow(1.0 - n.z, 2.4);

  // the aura's turn: one stroke. Its centre line is a spiral that starts near
  // the rim at uStart and curls about two turns in toward the middle. The head
  // travels along it, and the paint behind the head keeps spreading sideways,
  // so the oldest part of the stroke is widest and the arms merge into a fill.
  if (uGrow > 0.0 && uFade < 1.0) {
    const float TH = 12.0;          // the spiral's full sweep, in radians
    float head = uGrow * TH * 1.08;
    float phi = mod(atan(p.y, p.x) - uStart, 6.2832);
    vec2 uv = p*2.4;
    float wob = 0.06*snoise(uv + vec2(t*0.2, 3.0)) + 0.03*snoise(uv*3.2 - t*0.3);
    float cover = 0.0;
    // k = -1 is a short soft tail behind the start, so there is no seam
    for (int k = -1; k < 3; k++) {
      float th = phi + 6.2832*float(k);
      if (th > TH) break;
      // radius of the centre line here: near the rim, curling inward
      float rs = mix(0.86, 0.06, th / TH);
      float age = max(head - th, 0.0);
      float hw = 0.05 + 0.055*age;
      float d = abs(r - rs) + wob;
      float c = ss(hw, hw*0.55, d) * ss(head, head - 0.6, th) * ss(-1.6, 0.0, th);
      cover = max(cover, c);
    }
    // the last of it settles: gaps close to the rim and the middle
    cover = max(cover, ss(0.82, 1.0, uGrow));
    // the colour is dragged along the stroke, and relaxes as it settles
    vec2 q = rot(0.9*(1.0 - uGrow)*(1.0 - r)) * p;
    // feathering away: the grain thins from the rim in, softly
    float fd = ss(0.0, 1.0, uFade*1.5 - 0.5*(1.0 - r) + 0.15*snoise(p*3.0 + t*0.1));
    float m = cover * (1.0 - fd);
    float h = hash12(floor(fc / max(uDpr, 1.0)) + 9.0);
    if (h < m) {
      // the inner part of the swirl, so its dark outer ring stays out
      vec3 col = finish(aura(q*0.84, t), fc);
      // the glass's own edge on the colour, the shell's highlight comes after
      col = mix(col, vec3(0.96), fres*0.45);
      col *= 1.0 - 0.18*ss(0.955, 0.995, r);
      o = vec4(col, 1.0);
    }
  }

  // the rim, glass seen edge on, in soft neutral grey so the white orb still
  // reads on the white page, over the colour too
  float ra = clamp(fres*0.32 + ss(0.968, 0.996, r)*0.28, 0.0, 1.0);
  o = o*(1.0 - ra) + vec4(vec3(0.72)*ra, ra);

  // the highlight, top right, and the caustic along the inner bottom, over all
  vec2 hp = p - vec2(0.44, 0.53);
  float hl = ss(0.22, 0.02, length(hp * vec2(1.0, 1.2)));
  float crescent = ss(0.03, 0.0, abs(length(hp - vec2(-0.03, 0.02)) - 0.17)) * ss(-0.2, 0.15, hp.x - hp.y);
  float bot = ss(0.50, 0.86, r) * ss(0.15, -0.85, p.y) * (1.0 - ss(0.88, 0.97, r));
  float wa = clamp(hl*0.9 + crescent*0.5 + bot*0.6, 0.0, 1.0);
  o = o*(1.0 - wa) + vec4(vec3(wa), wa);

  gl_FragColor = o * edge;
}
`;

const VERT = "attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }";

export default function ClearOrb({ r, paused, className, style }: { r: number; paused?: boolean; className?: string; style?: React.CSSProperties }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const gl = cv.getContext("webgl", { antialias: false, alpha: true, premultipliedAlpha: true });
    if (!gl) return;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn("[clear-orb]", gl.getShaderInfoLog(s));
      return s;
    };
    const uniforms = KEYS.map((k) => `uniform vec3 ${k};`).join("\n");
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
    const U: Record<string, WebGLUniformLocation | null> = {};
    const u = (n: string) => (n in U ? U[n] : (U[n] = gl.getUniformLocation(prog, n)));
    const pal = AURAS.map((a) =>
      KEYS.map((k) => {
        const n = parseInt(a.palette[k].slice(1), 16);
        return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
      }),
    );
    // ?t= freezes the cycle at that many seconds, for checking stills
    const fixed = Number(new URLSearchParams(window.location.search).get("t") ?? NaN);

    let raf = 0;
    let size = "";
    let shownAura = -1;
    const t0 = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (pausedRef.current) return;
      const w = cv.clientWidth;
      if (!w) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const key = `${w}@${dpr}`;
      if (key !== size) {
        size = key;
        cv.width = cv.height = Math.round(w * dpr);
        gl.viewport(0, 0, cv.width, cv.height);
      }
      const T = Number.isFinite(fixed) ? fixed : (now - t0) / 1000;
      // whose turn, and where in it
      const k = Math.max(0, T - LEAD);
      const turn = Math.floor(k / TURN);
      const i = turn % AURAS.length;
      const local = T < LEAD ? -1 : k - turn * TURN;
      // eased in and out, so the small swirl in the middle is seen before it opens
      const g = local < 0 ? 0 : Math.min(1, local / GROW);
      const grow = g < 0.5 ? 4 * g * g * g : 1 - (-2 * g + 2) ** 3 / 2;
      const fade = local < GROW + HOLD ? 0 : Math.min(1, (local - GROW - HOLD) / FADE);
      if (i !== shownAura) {
        shownAura = i;
        KEYS.forEach((name, j) => {
          const c = pal[i][j];
          gl.uniform3f(u(name), c[0], c[1], c[2]);
        });
      }
      gl.uniform2f(u("uRes"), cv.width, cv.height);
      gl.uniform1f(u("uTime"), 20 + T + i * 7.3);
      gl.uniform1f(u("uR"), cv.width / 2);
      gl.uniform1f(u("uOrbR"), cv.width / 2);
      gl.uniform1f(u("uDpr"), dpr);
      gl.uniform1f(u("uGrow"), grow);
      gl.uniform1f(u("uFade"), fade);
      // each colour's stroke starts somewhere new on the rim
      gl.uniform1f(u("uStart"), 0.7 + turn * 2.3);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={ref} className={className} style={{ width: 2 * r, height: 2 * r, ...style }} aria-hidden />;
}
