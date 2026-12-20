"use client";

// The aura orb, ported from the aura orbs lab (labs/aura-orbs/orb.js): the
// stippled swirl inside a thick glass shell. Its intro is her own: a pause,
// molecule waves from the corners, then a swirl down into the glass. Here the page around it stays
// transparent, so the notch and the white page show through, and the orb
// lands where the face lens was.

import { useEffect, useRef } from "react";
import { bezier } from "../motion";
import type { Palette } from "./auras";

const vec = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  const f = (v: number) => (v / 255).toFixed(4);
  return `vec3(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
};

export const COMMON = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uR;
uniform float uDpr;
const vec3 PAPER = vec3(1.0);
const vec3 INK = vec3(0.0784, 0.0902, 0.1059);

vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec2 mod289(vec2 x){return x-floor(x*(1.0/289.0))*289.0;}
vec3 permute(vec3 x){return mod289(((x*34.0)+1.0)*x);}
float snoise(vec2 v){
  const vec4 C=vec4(0.211324865405187,0.366025403784439,-0.577350269189626,0.024390243902439);
  vec2 i=floor(v+dot(v,C.yy)); vec2 x0=v-i+dot(i,C.xx);
  vec2 i1=(x0.x>x0.y)?vec2(1.0,0.0):vec2(0.0,1.0);
  vec4 x12=x0.xyxy+C.xxzz; x12.xy-=i1; i=mod289(i);
  vec3 p=permute(permute(i.y+vec3(0.0,i1.y,1.0))+i.x+vec3(0.0,i1.x,1.0));
  vec3 m=max(0.5-vec3(dot(x0,x0),dot(x12.xy,x12.xy),dot(x12.zw,x12.zw)),0.0);
  m=m*m; m=m*m;
  vec3 x=2.0*fract(p*C.www)-1.0; vec3 h=abs(x)-0.5; vec3 ox=floor(x+0.5); vec3 a0=x-ox;
  m*=1.79284291400159-0.85373472095314*(a0*a0+h*h);
  vec3 g; g.x=a0.x*x0.x+h.x*x0.y; g.yz=a0.yz*x12.xz+h.yz*x12.yw;
  return 130.0*dot(m,g);
}
float hash12(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*0.1031);
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float ss(float a, float b, float x){ float k = clamp((x - a)/(b - a), 0.0, 1.0); return k*k*(3.0 - 2.0*k); }
`;

// orb 4 of the lab, the stippled swirl: two crescent lobes spinning yin yang
// style in a swirled ring, specks born at the heart
export const SWIRL = `
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
vec3 aura(vec2 q, float t){
  float r = length(q);
  float spin = t * 0.34;
  float ang = atan(q.y, q.x);
  float aa = ang + 1.9*r + spin*0.45 + 0.35*snoise(q*1.2 + vec2(t*0.09, -t*0.07));
  float w = 0.5 + 0.5*sin(2.0*aa);
  float w2 = 0.5 + 0.5*sin(2.0*aa + 2.1 + 0.6*sin(t*0.23));
  vec3 col = mix(NAVY, WINE, w);
  col = mix(col, CERISE, ss(0.55, 0.95, w2) * 0.8);
  col = mix(col, APRICOT, ss(0.82, 1.0, w) * ss(0.55, 0.95, r) * 0.55);
  col = mix(col, INDIGO, ss(0.5, 0.0, w2) * 0.6);
  col = mix(col, NIGHT, ss(0.82, 1.04, r) * 0.6);
  col = mix(col, VOID, ss(0.95, 1.08, r));
  float orbit = 0.31 + 0.045*sin(t*0.41);
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    float th = spin + fk * 3.14159265 + 0.18*sin(t*0.29 + fk*1.7);
    float lr = 0.53 + 0.05*sin(t*0.53 + fk*3.14159265);
    vec2 c = orbit * vec2(cos(th), sin(th));
    vec2 l = rot(-th) * (q - c);
    l = rot(0.55*length(l) * (1.0 + 0.25*sin(t*0.37 + fk))) * l;
    l *= 0.37 / lr;
    float dl = length(l * vec2(1.0, 0.92)) / 0.37;
    float m = ss(1.0, 0.72, dl);
    vec2 cut = l - vec2(-0.16, -0.12);
    m *= ss(0.17, 0.36, length(cut));
    float g = clamp(0.42 - l.x*1.5 + l.y*0.7, 0.0, 1.0);
    vec3 lc = mix(PEACH, BLUSH, ss(0.25, 0.5, g));
    lc = mix(lc, ORCHID, ss(0.45, 0.65, g));
    lc = mix(lc, ROSE, ss(0.45, 0.75, g));
    lc = mix(lc, SAGE, ss(0.7, 1.0, g) * 0.75);
    lc = mix(lc, LAVENDER, ss(0.6, 1.0, -l.x*2.0) * 0.4);
    col = mix(col, lc, m * 0.95);
  }
  float hb = 0.30 + 0.04*sin(t*0.61);
  col = mix(col, BERRY, ss(hb, 0.0, r) * 0.55);
  col = mix(col, BLUSH, ss(hb*0.7, 0.0, r) * 0.35);
  for (int j = 0; j < 56; j++) {
    float fj = float(j);
    float h1 = hash12(vec2(fj, 1.7)), h2 = hash12(vec2(fj, 9.1)), h3 = hash12(vec2(fj, 4.3));
    float life = fract(h1 + t * (0.035 + 0.04*h3));
    float pr = 0.03 + 0.78*life;
    float pa = h2*6.2832 + spin*1.2 + 2.2*life;
    vec2 pp = pr * vec2(cos(pa), sin(pa));
    float sz = (0.010 + 0.026*h3) * (0.7 + 0.9*life);
    float d = length(q - pp);
    float b = ss(sz, sz*0.45, d) * ss(0.0, 0.12, life) * ss(1.0, 0.7, life);
    vec3 pc = mix(APRICOT, ROSE, step(0.6, h3));
    pc = mix(pc, LAVENDER, step(0.88, h2));
    col = mix(col, pc, b * (0.55 + 0.45*h2));
  }
  return col;
}
`;

export const GLASS = `
vec3 finish(vec3 c, vec2 fc){
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  float h = hash12(floor(fc / max(uDpr, 1.0)));
  float dens = 0.30 + 0.70*ss(0.02, 0.55, lum);
  return mix(c*0.5, c*1.1, step(h, dens));
}
float shadowAt(vec2 p){
  vec2 s1 = (p - vec2(0.05, -1.0)) / vec2(0.82, 0.15);
  vec2 s2 = (p - vec2(0.02, -0.995)) / vec2(0.36, 0.045);
  return 0.16*exp(-dot(s1, s1)*1.6) + 0.30*exp(-dot(s2, s2)*1.8);
}
vec3 sphereNormal(vec2 p, float r){
  float rr = min(r, 0.9995);
  return vec3(p / max(r, 1e-4) * rr, sqrt(1.0 - rr*rr));
}
const float RI = 0.9;
const float DEPTH = 0.34;
vec3 auraInGlass(vec2 p, float r, vec3 n, float t, vec2 fc){
  vec3 I = vec3(0.0, 0.0, -1.0);
  vec3 rf = refract(I, n, 1.0/1.50);
  vec3 col = aura((p + rf.xy * DEPTH) / RI, t);
  if (r > 0.80) {
    vec3 rR = refract(I, n, 1.0/1.47);
    vec3 rB = refract(I, n, 1.0/1.53);
    float k = ss(0.80, 0.98, r);
    vec3 cR = aura((p + rR.xy * DEPTH) / RI, t);
    vec3 cB = aura((p + rB.xy * DEPTH) / RI, t);
    col = mix(col, vec3(cR.r, col.g, cB.b), k);
  }
  return finish(col, fc);
}
vec3 glassOver(vec3 col, vec2 p, float r, vec3 n, float g){
  float fres = pow(1.0 - n.z, 3.0);
  vec3 env = mix(vec3(1.0), PAPER*0.86, ss(0.2, -0.9, n.y));
  col = mix(col, env, fres * 0.55 * g);
  vec3 L = normalize(vec3(-0.5, 0.62, 0.62));
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(dot(n, H), 0.0), 160.0);
  vec2 hp = p - vec2(-0.40, 0.46) + (1.0 - g) * vec2(0.22, -0.16);
  hp = mat2(0.80, 0.60, -0.60, 0.80) * hp;
  float soft = ss(0.34, 0.0, length(hp * vec2(1.0, 1.9)));
  float rimDir = dot(p / max(r, 1e-4), normalize(vec2(-0.62, 0.78)));
  float rimL = ss(0.80, 0.97, r) * ss(0.15, 0.95, rimDir) * (1.0 - ss(0.985, 1.0, r));
  col = mix(col, vec3(1.0), clamp(soft*0.30 + rimL*0.45 + spec*0.85, 0.0, 1.0) * g);
  float cDir = dot(p / max(r, 1e-4), normalize(vec2(0.55, -0.84)));
  float caus = ss(0.55, 0.92, r) * (1.0 - ss(0.92, 0.985, r)) * ss(0.2, 1.0, cDir);
  col = 1.0 - (1.0 - col) * (1.0 - clamp(col, 0.0, 1.0) * caus * 0.55 * g);
  float edge = ss(0.955, 0.99, r) * (1.0 - ss(0.993, 1.0, r));
  col *= 1.0 - 0.22 * edge * (0.6 + 0.4*ss(0.3, -0.8, n.y)) * g;
  return clamp(col, 0.0, 1.0);
}
`;

// The intro, her direction: a beat of stillness after the notch, then the
// colour arrives as molecules in waves, top left corner first, then bottom
// right, top right, bottom left. Then they all swirl together, down into the
// glass like water, and the glass arrives. Premultiplied alpha, so the page
// shows around it.
const MAIN = `
uniform float uT;        // seconds since the intro began
uniform float uSwayPh;
uniform float uSwayAmp;
uniform float uFieldS;
uniform float uSuck;
uniform float uGlass;
uniform float uShadow;
uniform float uOn;       // 1 while the molecules are on the page
uniform vec2  uC;
mat2 rot2(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float easeInOut(float x){ x = clamp(x, 0.0, 1.0); return x*x*(3.0 - 2.0*x); }
float easeOut(float x){ x = clamp(x, 0.0, 1.0); return 1.0 - (1.0-x)*(1.0-x)*(1.0-x); }
// where a page point lands on the swirling colour field
vec2 fieldQ(vec2 P){
  vec2 F = P;
  F.x -= uSwayAmp * sin(uSwayPh - (P.y - uC.y)*0.55);
  vec2 q = (F - uC) / uFieldS;
  float k = easeInOut(uSuck * 1.35 - 0.35 * clamp(length(q), 0.0, 1.0));
  return rot2(12.566 * k) * q;
}
void main(){
  vec2 fc = gl_FragCoord.xy;
  vec2 P = (fc - 0.5*uRes) / (uR * uDpr);
  float t = uTime;
  vec2 p = P - uC;
  float r = length(p);
  float sh = shadowAt(p) * uShadow;
  vec4 o = vec4(INK * sh, sh);
  if (uOn > 0.0) {
    // the same swirl texture as the orb, arriving in soft organic clouds:
    // four waves, each spreading from its corner on its own beat, their
    // edges warped by noise and dissolving in fine grain
    float diag = length(uRes);
    vec2 corners[4];
    corners[0] = vec2(0.0, uRes.y);
    corners[1] = vec2(uRes.x, 0.0);
    corners[2] = uRes;
    corners[3] = vec2(0.0);
    vec2 uv = fc / diag;
    float rev = 0.0;
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      // each wave reaches a bit past the middle, so the corners read one by one
      float front = easeOut((uT - 0.9*fi) / 2.2) * 0.62;
      float d = length(fc - corners[i]) / diag
              + 0.10*snoise(uv*3.2 + vec2(fi*5.3, t*0.06))
              + 0.04*snoise(uv*9.0 + vec2(t*0.1, fi*2.1));
      rev = max(rev, ss(front, front - 0.12, d));
    }
    // swirling together gathers the rest in
    rev = max(rev, ss(0.25, 0.75, uSuck));
    vec2 q = fieldQ(P);
    float a = rev * (1.0 - ss(0.84, 1.0, length(q)));
    float h = hash12(floor(fc / max(uDpr, 1.0)) + 9.0);
    if (step(h, a) > 0.0) o = vec4(finish(aura(q, t), fc), 1.0);
  }
  if (uGlass > 0.0 && r < 1.02) {
    vec3 n = sphereNormal(p, r);
    vec3 g = glassOver(auraInGlass(p, r, n, t, fc), p, r, n, uGlass);
    float aa = 1.2 / (uR * uDpr);
    o = mix(o, vec4(g, 1.0), ss(1.0, 1.0 - aa, r) * uGlass);
  }
  gl_FragColor = o;
}
`;

const VERT = "attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }";

const HER = bezier(0.2, 0.8, 0.1, 1);
const PULL = bezier(0.6, 0, 0.1, 1);
const seg = (k: number, a: number, b: number) => Math.min(1, Math.max(0, (k - a) / (b - a)));
// the timeline, real seconds from when the orb mounts
const PAUSE = 1.3; // the notch finishes its gulp (about 0.65 s), then a beat of stillness
const WAVES = PAUSE; // four corner waves, 0.9 s apart, each about 1.9 s
const SWIRL_AT = PAUSE + 4.4; // they all swirl together
const SWIRL_S = 2.4;
const GLASS_AT = SWIRL_AT + SWIRL_S - 0.3;
/** the intro is done by here: the glass is in, the molecules are gone */
export const AURA_INTRO_S = GLASS_AT + 0.45;

type Props = {
  palette: Palette;
  /** orb centre and radius, stage CSS px */
  cx: number;
  cy: number;
  R: number;
  out: boolean;
  className?: string;
  /** freeze the intro at this many seconds, for checking stills */
  at?: number;
  /** fires once, on the frame the glass starts to land */
  onSettled?: () => void;
};

export default function AuraOrb({ palette, cx, cy, R, out, className, at, onSettled }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const settledRef = useRef(onSettled);
  useEffect(() => {
    settledRef.current = onSettled;
  }, [onSettled]);
  const geo = useRef({ cx, cy, R });
  useEffect(() => {
    geo.current = { cx, cy, R };
  }, [cx, cy, R]);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const gl = cv.getContext("webgl", { antialias: false, alpha: true, premultipliedAlpha: true });
    if (!gl) return;
    const consts = Object.entries(palette)
      .map(([k, v]) => `const vec3 ${k} = ${vec(v)};`)
      .join("\n");
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn("[aura-orb]", gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, COMMON + consts + SWIRL + GLASS + MAIN));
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

    let size = "";
    let raf = 0;
    let settled = false;
    const t0 = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const key = `${w}x${h}@${dpr}`;
      if (key !== size) {
        size = key;
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
        gl.viewport(0, 0, cv.width, cv.height);
      }
      const T = at ?? (now - t0) / 1000;
      if (!settled && T >= GLASS_AT) {
        settled = true;
        settledRef.current?.();
      }
      const g = geo.current;
      // the orb centre in R units from the canvas centre, y up
      const C: [number, number] = [(g.cx - w / 2) / g.R, (h / 2 - g.cy) / g.R];
      // the field starts big enough to cover the page from the orb centre
      const far = Math.max(Math.hypot(g.cx, g.cy), Math.hypot(w - g.cx, g.cy), Math.hypot(g.cx, h - g.cy), Math.hypot(w - g.cx, h - g.cy));
      const S0 = (far / g.R) * 1.18;
      const suck = PULL(seg(T, SWIRL_AT, SWIRL_AT + SWIRL_S));
      const glass = HER(seg(T, GLASS_AT, GLASS_AT + 0.45));
      const sway = seg(T, WAVES, SWIRL_AT + 0.6);
      gl.uniform2f(u("uRes"), cv.width, cv.height);
      gl.uniform1f(u("uTime"), 20 + T);
      gl.uniform1f(u("uR"), g.R);
      gl.uniform1f(u("uDpr"), dpr);
      gl.uniform1f(u("uT"), T - WAVES);
      gl.uniform1f(u("uOn"), T > WAVES && T < AURA_INTRO_S ? 1 : 0);
      gl.uniform1f(u("uSwayPh"), 2 * Math.PI * sway);
      gl.uniform1f(u("uSwayAmp"), 0.22 * Math.sin(Math.PI * sway));
      gl.uniform1f(u("uFieldS"), S0 + (1 - S0) * suck);
      gl.uniform1f(u("uSuck"), suck);
      gl.uniform1f(u("uGlass"), glass);
      gl.uniform1f(u("uShadow"), glass);
      gl.uniform2f(u("uC"), C[0], C[1]);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [palette, at]);

  return <canvas ref={ref} className={className} data-out={out} aria-hidden />;
}
