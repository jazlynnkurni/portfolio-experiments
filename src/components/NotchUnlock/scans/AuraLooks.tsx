"use client";

// Five looks for the aura scan, each true to one reference. In every one you
// stay in your own colours, cut out by MediaPipe's person outline, and the
// aura lives behind you and past the circle, in the colours of the aura your
// face is reading as.
//   12 Aura Polaroid: an instant aura photograph (Radiant Human, AuraCam 6000).
//      Saturated colour clouds fill everything behind you, one colour each
//      side, a bright bloom hugging your outline, film grain.
//   13 Halo: one luminous halo hugging your head and shoulders, over your own room,
//      breathing, with a faint glow past the circle.
//   14 Crescents: her favourite orb (Rafaela Mascaro): two swirled crescent
//      lobes turning behind you over your own room (no white cut-out), a ring
//      turning against them past the circle, bokeh specks born at the heart
//      that spiral out. Her pick, the default scan.
//   15 Light leak: film light-leak bands (Michael Askew) sliding behind you and
//      across the page, an ember fringe where they fade, grain.
//   16 Spectral arc: smooth, no grain (ojovivo): a soft colour blob behind
//      you, a crisp spectral arc around it that runs past the circle, a small
//      ring dot orbiting.

import { useEffect, useRef } from "react";
import { AURAS, auraFor, moodOf, roundness, type Palette } from "../aura/auras";
import { loadSegmenter, segmentFrame, type BodyMask } from "../segment";
import { LensCanvas, useLensGL, useScanClock } from "./lensGL";
import type { ScanProps } from "./shared";

// the colours of an aura that lead: its two ring colours, two lobe colours
// and its complementary accent
const LEAD: (keyof Palette)[] = ["WINE", "CERISE", "ORCHID", "PEACH", "LAVENDER"];

const HEAD = `
uniform sampler2D uMask;
uniform float uHasMask;
uniform vec3 uC0, uC1, uC2, uC3, uC4;
// no body model (camera off, or not ready yet): a head and shoulders from
// the face box
float standIn(vec2 p){
  vec2 c = uFace.xy;
  vec2 sz = max(uFace.zw, vec2(0.22, 0.28));
  float head = length((p - c) / (sz * vec2(1.0, 1.12)));
  vec2 bc = c + vec2(0.0, sz.y * 2.3);
  float body = length((p - bc) / vec2(sz.x * 2.5, sz.y * 1.4));
  return max(ss(1.06, 0.94, head), ss(1.06, 0.94, body));
}
float bodyMask(vec2 p){
  vec2 css = p * (uR / uDpr);
  vec2 t = css / uK;
  t.x *= (uMirror > 0.5) ? -1.0 : 1.0;
  vec2 uv = (t + 0.5*uCamSize) / uCamSize;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return texture2D(uMask, uv).r;
}
// the person, 0..1, at a point in lens units; uHasMask eases 0 to 1 when the
// real outline arrives, so the stand-in hands over without a pop
float person(vec2 p){
  if (uHasMask < 0.001) return standIn(p);
  if (uHasMask > 0.999) return bodyMask(p);
  return mix(standIn(p), bodyMask(p), uHasMask);
}
float pb(vec2 p, float rad){
  float s = person(p) * 0.2;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7854;
    s += person(p + rad * vec2(cos(a), sin(a))) * 0.1;
  }
  return s;
}
vec3 ramp(float x){
  x = fract(x) * 5.0;
  vec3 c = mix(uC0, uC1, ss(0.0, 1.0, x));
  c = mix(c, uC2, ss(1.0, 2.0, x));
  c = mix(c, uC3, ss(2.0, 3.0, x));
  c = mix(c, uC4, ss(3.0, 4.0, x));
  return mix(c, uC0, ss(4.0, 5.0, x));
}
vec2 rot(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(c*p.x - s*p.y, s*p.x + c*p.y); }
`;

const MAIN = `
void main(){
  vec2 p = lensP();
  float r = length(p);
  float t = uTime;
  float edge = ss(1.0, 1.0 - 1.5/uR, r);
  float span = 0.5*uRes.x/uR - 1.0;
  if (edge <= 0.0) {
    vec4 o = outer(p, r, r - 1.0, span, t);
    float a = clamp(o.a * ss(span, span*0.6, r - 1.0), 0.0, 1.0);
    gl_FragColor = vec4(o.rgb * a, a);
    return;
  }
  vec4 f = field(p, r, t);
  // behind you: white, or your own room when the look keeps it
  vec3 col = mix(mix(vec3(1.0), cam(p), BG), f.rgb, clamp(f.a, 0.0, 1.0));
  // you, in your own colours, in front
  float me = ss(0.35, 0.65, person(p));
  col = mix(col, cam(p), me);
  col += (hash12(floor(gl_FragCoord.xy / uDpr) + floor(t*12.0)) - 0.5) * GRAIN;
  // a hairline at the lens edge, black at 10%
  float hair = ss(1.0 - 2.0/uR, 1.0 - 1.0/uR, r);
  col = mix(col, col * 0.9, hair);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0) * edge;
}
`;

// 12 Aura Polaroid
const POLAROID = `
const float GRAIN = 0.07;
const float BG = 0.0;
vec3 clouds(vec2 p, float t){
  vec2 q = p + 0.3*vec2(snoise(p*0.8 + vec2(t*0.11, 0.0)), snoise(p*0.8 + vec2(4.0, -t*0.09)));
  vec3 c = mix(uC0, uC1, ss(-0.55, 0.55, q.x + 0.35*snoise(q*1.2 + t*0.07)));
  c = mix(c, uC2, ss(0.0, -0.95, q.y + 0.25*snoise(q*1.5 - t*0.08)) * 0.85);
  c = mix(c, uC3, ss(0.45, 1.15, q.y + 0.4*snoise(q*1.1 - t*0.06)) * 0.75);
  return c;
}
vec4 field(vec2 p, float r, float t){
  vec3 c = clouds(p, t);
  // the bright bloom right around your outline
  float bloom = 0.55*pb(p, 0.1) + 0.45*pb(p, 0.24);
  c = mix(c, vec3(1.0), ss(0.05, 0.6, bloom) * 0.5);
  return vec4(c, 0.95 * ss(0.0, 1.4, t));
}
vec4 outer(vec2 p, float r, float d, float span, float t){
  return vec4(clouds(p, t), 0.9 * exp(-d / 0.32) * ss(0.0, 1.4, t));
}
`;

// 13 Halo
const HALO = `
const float GRAIN = 0.025;
const float BG = 1.0;
vec4 field(vec2 p, float r, float t){
  float g = 0.35*pb(p, 0.08) + 0.35*pb(p, 0.2) + 0.3*pb(p, 0.38);
  float breathe = 0.88 + 0.12*sin(t*1.6);
  float reach = ss(0.2, 2.2, t);
  vec3 c = mix(uC2, uC0, ss(0.15, 0.65, g));
  c = mix(c, vec3(1.0), ss(0.6, 0.95, g) * 0.35);
  float a = ss(mix(0.6, 0.04, reach), 0.6, g * breathe);
  return vec4(c, a);
}
vec4 outer(vec2 p, float r, float d, float span, float t){
  float breathe = 0.88 + 0.12*sin(t*1.6);
  vec3 c = mix(uC2, uC0, 0.5 + 0.5*snoise(p*1.2 + t*0.1));
  return vec4(c, 0.4 * exp(-d / 0.16) * breathe * ss(0.6, 2.2, t));
}
`;

// 14 Crescents
const CRESCENTS = `
const float GRAIN = 0.05;
const float BG = 1.0;
// bokeh specks born at the heart, spiralling out, growing and fading
float specks(vec2 p, float t){
  float s = 0.0;
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    float ph = fract(t*0.11 + fi*0.0625);
    float rad = ph * 1.5;
    float ang = fi*2.4 + ph*3.2 + t*0.25;
    vec2 c = rad * vec2(cos(ang), sin(ang));
    float sz = 0.012 + 0.035*ph;
    s += ss(sz, sz*0.55, length(p - c)) * sin(ph*3.1416) * 0.8;
  }
  return s;
}
vec4 field(vec2 p, float r, float t){
  vec2 q = rot(p, -t*0.34);
  // swirl: inner turns more than outer
  q = rot(q, 1.4*(1.0 - r));
  // the lobes orbit wide, so they show around you rather than behind you
  float lobeA = ss(0.62, 0.42, length(q - vec2(0.0, -0.58))) * ss(0.22, 0.4, length(q - vec2(0.2, -0.7)));
  float lobeB = ss(0.62, 0.42, length(q - vec2(0.0, 0.58))) * ss(0.22, 0.4, length(q - vec2(-0.2, 0.7)));
  float n = snoise(q*2.6 + t*0.15);
  vec3 a = mix(uC0, uC2, 0.5 + 0.5*n);
  vec3 b = mix(uC1, uC4, 0.5 - 0.5*n);
  float la = lobeA * (0.75 + 0.25*sin(t*1.2));
  float lb = lobeB * (0.75 + 0.25*sin(t*1.2 + 3.1416));
  vec3 c = mix(a, b, lb / max(la + lb, 0.001));
  float al = clamp(la + lb, 0.0, 1.0);
  // stipple at the lobe edges
  al *= step(hash12(floor(gl_FragCoord.xy / uDpr)), 0.6 + 0.6*al);
  float sp = specks(p, t);
  c = mix(c, mix(uC3, vec3(1.0), 0.4), clamp(sp, 0.0, 1.0));
  al = max(al, clamp(sp, 0.0, 1.0));
  return vec4(c, al * ss(0.0, 1.2, t));
}
vec4 outer(vec2 p, float r, float d, float span, float t){
  // the ring turns against the lobes
  vec2 q = rot(p, t*0.5);
  float n = snoise(vec2(atan(q.y, q.x)*1.5915, d*3.0) + t*0.2);
  vec3 c = ramp(0.5 + 0.35*n + atan(q.y, q.x)/6.2832);
  float ring = exp(-d / 0.1) * (0.7 + 0.3*n);
  float sp = clamp(specks(p, t), 0.0, 1.0);
  c = mix(c, mix(uC3, vec3(1.0), 0.4), sp);
  return vec4(c, max(ring * 0.85, sp) * ss(0.0, 1.2, t));
}
`;

// 15 Light leak
const LEAK = `
const float GRAIN = 0.08;
const float BG = 0.0;
vec4 leak(vec2 p, float t){
  vec2 dir = normalize(vec2(1.0, -0.62));
  float u = dot(p, dir);
  float v = dot(p, vec2(-dir.y, dir.x));
  float x = u*0.55 - t*0.07 + 0.12*snoise(vec2(v*0.9, t*0.08));
  vec3 c = ramp(x);
  // the leak pours in from the top right and fades toward the bottom left
  float a = ss(-1.1, 0.25, u + 0.35*snoise(p*1.1 + vec2(t*0.12, -t*0.05)));
  // an ember fringe where it fades
  float fringe = ss(0.05, 0.25, a) * ss(0.55, 0.25, a);
  c = mix(c, min(uC3 * 1.25 + 0.08, vec3(1.0)), fringe * 0.7);
  return vec4(c, a);
}
vec4 field(vec2 p, float r, float t){
  vec4 l = leak(p, t);
  return vec4(l.rgb, l.a * 0.95 * ss(0.0, 1.5, t));
}
vec4 outer(vec2 p, float r, float d, float span, float t){
  vec4 l = leak(p, t);
  return vec4(l.rgb, l.a * 0.85 * exp(-d / 0.4) * ss(0.0, 1.5, t));
}
`;

// 16 Spectral arc
const ARC = `
const float GRAIN = 0.0;
const float BG = 0.0;
vec2 blobC(float t){ return vec2(0.06*sin(t*0.4), -0.12 + 0.04*sin(t*0.6)); }
// the crisp spectral arc and the small ring dot, anywhere on the canvas
vec4 marks(vec2 p, float t){
  float px = 1.5 / uR;
  vec2 c = blobC(t);
  vec2 v = p - c;
  float d = length(v);
  float ang = atan(v.y, v.x);
  float R0 = 1.06 + 0.02*sin(t*0.7);
  // the arc spans the top, growing in from one end
  float open = ss(0.0, 2.4, t);
  float on = ss(-0.2, 0.0, -ang) * ss(-3.1416 * open - 0.01, -3.1416 * open + 0.2, ang);
  float band = ss(R0 - 0.07 - px, R0 - 0.07, d) * ss(R0 + px, R0, d) * on;
  vec3 sc = ramp((ang + 3.1416) / 3.1416 + t*0.026);
  // the ring dot
  float oa = t*0.5 + 0.6;
  vec2 dc = c + vec2(cos(oa), sin(oa)) * 1.22;
  float dd = length(p - dc);
  float ring = ss(0.045 + px, 0.045, dd) * ss(0.028 - px, 0.028, dd) * ss(0.4, 1.2, t);
  vec3 col = mix(sc, uC4, ring / max(band + ring, 0.001));
  return vec4(col, clamp(band + ring, 0.0, 1.0));
}
vec4 field(vec2 p, float r, float t){
  vec2 c = blobC(t);
  vec2 v = p - c;
  float w = 0.04*snoise(v*2.0 + t*0.2);
  float blob = ss(0.84 + w, 0.8 + w, length(v * vec2(1.0, 1.05)));
  vec3 bc = ramp(0.5 + 0.18*snoise(v*1.3 + t*0.08) + t*0.026 + v.y*0.25);
  vec4 m = marks(p, t);
  vec3 col = mix(bc, m.rgb, m.a);
  return vec4(col, max(blob * 0.92 * ss(0.0, 1.4, t), m.a));
}
vec4 outer(vec2 p, float r, float d, float span, float t){
  return marks(p, t);
}
`;

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

function AuraLook({ frag, faceRef, R, M, live, videoRef, mirrorRef, faceElRef, onDone, armed = true }: ScanProps & { frag: string }) {
  const maskRef = useRef<BodyMask | null>(null);

  // the person outline, every frame, while live
  useEffect(() => {
    if (!live) return;
    let raf = 0;
    let stop = false;
    loadSegmenter().then((seg) => {
      if (!seg || stop) return;
      // about 30 a second is plenty for an outline, and leaves the frame
      // budget to the face model and the shader
      let last = 0;
      const tick = (now: number) => {
        raf = requestAnimationFrame(tick);
        if (now - last < 32) return;
        last = now;
        const v = videoRef.current;
        if (v) maskRef.current = segmentFrame(seg, v, performance.now(), maskRef.current);
      };
      raf = requestAnimationFrame(tick);
    });
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
    };
  }, [live, videoRef]);

  // the colours ease toward the aura the face is reading as
  const st = useRef<{ tex: WebGLTexture | null; gl: WebGLRenderingContext | null; stamp: number; cur: number[][] | null; avg: { smile: number; sad: number; ratio: number }; prev: number; has: number }>({
    has: 0,
    tex: null,
    gl: null,
    stamp: -1,
    cur: null,
    avg: { smile: 0.1, sad: 0.1, ratio: 0.8 },
    prev: 0,
  });

  const ref = useLensGL({
    frag,
    faceRef,
    R,
    M,
    live,
    videoRef,
    mirrorRef,
    faceElRef,
    armed,
    onFrame: (gl, u) => {
      const s = st.current;
      // t holds at 0 while waiting, so pace by the wall clock
      const wall = performance.now() / 1000;
      const dt = Math.min(0.05, Math.max(0, wall - s.prev));
      s.prev = wall;
      // the body mask on texture unit 1
      if (s.gl !== gl) {
        s.gl = gl;
        s.tex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, s.tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 1, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array([0]));
      }
      const m = maskRef.current;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, s.tex);
      if (m && m.stamp !== s.stamp) {
        s.stamp = m.stamp;
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, m.w, m.h, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, m.data);
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(u("uMask"), 1);
      // your real outline takes over from the stand-in shape softly
      s.has += ((live && m ? 1 : 0) - s.has) * (1 - Math.exp(-dt / 0.25));
      gl.uniform1f(u("uHasMask"), s.has);

      // the live read, smoothed, picks the aura the colours lean toward
      const f = faceRef.current;
      if (f?.present) {
        const k = 1 - Math.exp(-dt / 0.8);
        s.avg.smile += (f.smile - s.avg.smile) * k;
        s.avg.sad += (f.sad - s.avg.sad) * k;
        if (f.ratio > 0) s.avg.ratio += (f.ratio - s.avg.ratio) * k;
      }
      const aura = auraFor({ round: roundness(s.avg.ratio), mood: moodOf(s.avg.smile, s.avg.sad) }) ?? AURAS[0];
      const target = LEAD.map((key) => rgb(aura.palette[key]));
      if (!s.cur) s.cur = target.map((c) => [...c]);
      const kc = 1 - Math.exp(-dt / 0.7);
      s.cur.forEach((c, i) => {
        for (let j = 0; j < 3; j++) c[j] += (target[i][j] - c[j]) * kc;
        gl.uniform3f(u(`uC${i}`), c[0], c[1], c[2]);
      });
    },
  });
  // with the 1.2 s thaw and frame lag, the camera is open under 4.5 s in all
  useScanClock(faceRef, live, 3.1, onDone, armed);
  return <LensCanvas canvasRef={ref} R={R} M={M} />;
}

const F = {
  polaroid: HEAD + POLAROID + MAIN,
  halo: HEAD + HALO + MAIN,
  crescents: HEAD + CRESCENTS + MAIN,
  leak: HEAD + LEAK + MAIN,
  arc: HEAD + ARC + MAIN,
};

export const AuraPolaroid = (p: ScanProps) => <AuraLook {...p} frag={F.polaroid} />;
export const AuraHalo = (p: ScanProps) => <AuraLook {...p} frag={F.halo} />;
export const AuraCrescents = (p: ScanProps) => <AuraLook {...p} frag={F.crescents} />;
export const AuraLeak = (p: ScanProps) => <AuraLook {...p} frag={F.leak} />;
export const AuraArc = (p: ScanProps) => <AuraLook {...p} frag={F.arc} />;
