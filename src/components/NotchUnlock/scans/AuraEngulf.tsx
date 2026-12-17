"use client";

// Scan 11, Aura: no camera screen, no grey. You stand cut out on white in
// your own colours, and aura colours radiate out around your outline only,
// swaying like flame, breathing, with waves travelling outward, and the same
// colours radiate past the circle onto the page. It never tints you. It follows your body (MediaPipe's person outline) and your face, and the
// colours lean toward the aura your face is reading as, while it reads.

import { useEffect, useRef } from "react";
import { AURAS, auraFor, moodOf, roundness, type Palette } from "../aura/auras";
import { loadSegmenter, segmentFrame, type BodyMask } from "../segment";
import { LensCanvas, useLensGL, useScanClock } from "./lensGL";
import type { ScanProps } from "./shared";

// the colours of an aura that lead the glow: its two ring colours, two lobe
// colours and its complementary accent
const LEAD: (keyof Palette)[] = ["WINE", "CERISE", "ORCHID", "PEACH", "LAVENDER"];

const FRAG = `
uniform sampler2D uMask;
uniform float uHasMask;
uniform vec3 uC0, uC1, uC2, uC3, uC4;
// the person, 0..1, at a point in lens units
float person(vec2 p){
  if (uHasMask < 0.5) {
    // no body model (camera off): a head and shoulders from the face box
    vec2 c = uFace.xy;
    vec2 sz = max(uFace.zw, vec2(0.22, 0.28));
    float head = length((p - c) / (sz * vec2(1.0, 1.12)));
    vec2 bc = c + vec2(0.0, sz.y * 2.3);
    float body = length((p - bc) / vec2(sz.x * 2.5, sz.y * 1.4));
    return max(ss(1.06, 0.94, head), ss(1.06, 0.94, body));
  }
  vec2 css = p * (uR / uDpr);
  vec2 t = css / uK;
  t.x *= (uMirror > 0.5) ? -1.0 : 1.0;
  vec2 uv = (t + 0.5*uCamSize) / uCamSize;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return texture2D(uMask, uv).r;
}
float personBlur(vec2 p, float rad){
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
// the halo colour at a point, shared inside and outside the rim so the glow
// crosses it without a seam
vec3 haloCol(vec2 p, float r, float t, out float n2){
  vec2 dir = p / max(r, 0.0001);
  n2 = snoise(p*1.4 - dir*t*0.5) * 0.6 + snoise(p*3.0 - dir*t*0.9) * 0.25;
  return ramp(0.5 + 0.4*n2 + atan(dir.y, dir.x)/6.2832 + t*0.06);
}
void main(){
  vec2 p = lensP();
  float r = length(p);
  float edge = ss(1.0, 1.0 - 1.5/uR, r);
  float t = uTime;
  if (edge <= 0.0) {
    // past the circle: the same aura radiates out onto the page, in waves
    // that travel outward and tongues that sway, fading before the edge
    float d = r - 1.0;
    float span = 0.5*uRes.x/uR - 1.0;
    vec2 dir = p / r;
    float n2;
    vec3 halo = haloCol(p, r, t, n2);
    float grow = ss(0.3, 2.4, t);
    float tongue = 0.75 + 0.45*snoise(dir*1.8 + vec2(t*0.45, -t*0.38));
    float fall = exp(-d / ((0.16 + 0.26*grow) * tongue));
    float waves = 0.76 + 0.24*sin(d*14.0 - t*3.2 + n2*2.0);
    float breathe = 0.88 + 0.12*sin(t*1.7);
    float a = fall * waves * breathe * ss(0.0, 0.6, t) * ss(span, span*0.7, d) * 0.9;
    a = clamp(a, 0.0, 1.0);
    gl_FragColor = vec4(halo * a, a);
    return;
  }

  float me = ss(0.35, 0.65, person(p));
  // the glow is sampled through a moving warp, so its edge licks and sways
  // like flame instead of tracing you stiffly
  vec2 w = vec2(snoise(p*2.1 + vec2(0.0, t*0.7)), snoise(p*2.1 + vec2(5.2, -t*0.6)));
  vec2 q = p + w * (0.05 + 0.05*r);
  // how near the outline, from outside: wide soft samples of the figure
  float g = 0.3*personBlur(q, 0.06) + 0.3*personBlur(q, 0.15) + 0.25*personBlur(q, 0.28) + 0.15*personBlur(q, 0.46);

  // the colour streams outward from your face and drifts
  vec2 away = normalize(p - uFace.xy + vec2(0.0001));
  float n = snoise(p*1.6 - away*t*0.45) * 0.55 + snoise(p*3.4 - away*t*0.8) * 0.25;
  vec3 aura = ramp(0.5 + 0.45*n + g*0.9 + t*0.08);

  // radiate: the glow grows out from your outline, breathing, with waves
  // that keep travelling outward
  float reach = ss(0.2, 2.0, t);
  float breathe = 0.5 + 0.5*sin(t*1.7);
  float thr = mix(0.5, 0.004 + 0.02*breathe, reach);
  float glow = ss(thr, thr + 0.1, g) * (0.6 + 0.4*ss(0.0, 0.5, g));
  float waves = 0.74 + 0.26*sin(g*18.0 + t*3.4 + n*2.4);
  // tongues of colour that flicker out from the edge
  float tongues = 0.85 + 0.15*snoise(vec2(atan(away.y, away.x)*2.0, t*1.3 - g*4.0));
  vec3 col = mix(vec3(1.0), aura, clamp(glow * waves * tongues, 0.0, 1.0) * (1.0 - me) * 0.96);

  // the outer glow carries in over the rim, so circle and page read as one
  float n3;
  vec3 halo = haloCol(p, r, t, n3);
  float rimIn = exp(-(1.0 - r) / 0.1) * (0.76 + 0.24*sin(-t*3.2 + n3*2.0));
  col = mix(col, halo, rimIn * 0.85 * ss(0.0, 0.6, t) * (1.0 - me));

  // you, in your own colours, untouched
  col = mix(col, cam(p), me);

  // a little grain, and a hairline at the lens edge, black at 10%
  col += (hash12(floor(gl_FragCoord.xy / uDpr) + floor(t*12.0)) - 0.5) * 0.03;
  float hair = ss(1.0 - 2.0/uR, 1.0 - 1.0/uR, r);
  col = mix(col, col * 0.9, hair);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0) * edge;
}
`;

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export default function AuraEngulf({ faceRef, R, M, live, videoRef, mirrorRef, faceElRef, onDone }: ScanProps) {
  const maskRef = useRef<BodyMask | null>(null);

  // the person outline, every frame, while live
  useEffect(() => {
    if (!live) return;
    let raf = 0;
    let stop = false;
    loadSegmenter().then((seg) => {
      if (!seg || stop) return;
      const tick = () => {
        raf = requestAnimationFrame(tick);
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
  const st = useRef<{ tex: WebGLTexture | null; gl: WebGLRenderingContext | null; stamp: number; cur: number[][] | null; avg: { smile: number; sad: number; ratio: number }; prev: number }>({
    tex: null,
    gl: null,
    stamp: -1,
    cur: null,
    avg: { smile: 0.1, sad: 0.1, ratio: 0.8 },
    prev: 0,
  });

  const ref = useLensGL({
    frag: FRAG,
    faceRef,
    R,
    M,
    live,
    videoRef,
    mirrorRef,
    faceElRef,
    onFrame: (gl, u, t) => {
      const s = st.current;
      const dt = Math.min(0.05, Math.max(0, t - s.prev));
      s.prev = t;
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
      gl.uniform1f(u("uHasMask"), live && m ? 1 : 0);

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
  useScanClock(faceRef, live, 5.6, onDone);
  return <LensCanvas canvasRef={ref} R={R} M={M} />;
}
