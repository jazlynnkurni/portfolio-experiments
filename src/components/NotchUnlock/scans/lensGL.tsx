"use client";

// The camera as a texture, for the scans that never show the raw feed. One
// WebGL canvas the size of the overlay (the lens plus M on each side) draws a
// fragment shader over the lens, sampling the mirrored webcam (or the camera
// off stand-in image) with the same cover crop the face tracker uses, so the
// landmarks and the picture line up. While it runs, the plain video layer in
// the lens is hidden.

import { type RefObject, useEffect, useRef } from "react";
import type { Face } from "../face";
import { PAD } from "./shared";

/** GLSL shared by every lens shader: helpers, the camera and the face */
export const LENS_COMMON = `
precision highp float;
uniform vec2 uRes;       // canvas px
uniform float uDpr;
uniform float uR;        // lens radius, canvas px
uniform float uTime;     // seconds since the scan began
uniform sampler2D uCam;
uniform vec2 uCamSize;   // texture px
uniform float uK;        // cover scale, CSS px per texture px
uniform float uMirror;   // 1 for the webcam, 0 for the still
uniform float uS;        // side of the face layer, CSS px
uniform vec4 uFace;      // face box centre and half size, in lens units
uniform float uHas;      // 1 while a face is found
float ss(float a, float b, float x){ float k = clamp((x - a)/(b - a), 0.0, 1.0); return k*k*(3.0 - 2.0*k); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec2 mod289(vec2 x){return x-floor(x*(1.0/289.0))*289.0;}
vec3 permute(vec3 x){return mod289(((x*34.0)+1.0)*x);}
float snoise(vec2 v){
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy)); vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz; x12.xy -= i1; i = mod289(i);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0);
  m = m*m; m = m*m;
  vec3 x = 2.0*fract(p*C.www) - 1.0; vec3 h = abs(x) - 0.5; vec3 ox = floor(x + 0.5); vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314*(a0*a0 + h*h);
  vec3 g; g.x = a0.x*x0.x + h.x*x0.y; g.yz = a0.yz*x12.xz + h.yz*x12.yw;
  return 130.0*dot(m, g);
}
// lens units: (0,0) the lens centre, radius 1, y down like the page
vec2 lensP(){ vec2 fc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y); return (fc - 0.5*uRes) / uR; }
// the camera at a point in lens units, cropped and mirrored like the tracker
vec3 cam(vec2 p){
  vec2 css = p * (uR / uDpr);                 // CSS px from the lens centre
  vec2 t = css / uK;                          // texture px from its centre
  t.x *= (uMirror > 0.5) ? -1.0 : 1.0;
  vec2 uv = (t + 0.5*uCamSize) / uCamSize;
  return texture2D(uCam, clamp(uv, 0.001, 0.999)).rgb;
}
float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
// a soft blur, radius in lens units
vec3 camBlur(vec2 p, float rad){
  vec3 s = cam(p) * 0.2;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7854;
    s += cam(p + rad * vec2(cos(a), sin(a))) * 0.07;
    s += cam(p + rad * 0.5 * vec2(cos(a + 0.39), sin(a + 0.39))) * 0.03;
  }
  return s;
}
`;

const VERT = "attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }";

type Opts = {
  /** the shader body, after LENS_COMMON; must write gl_FragColor (premultiplied) */
  frag: string;
  faceRef: RefObject<Face>;
  R: number;
  M: number;
  live: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  mirrorRef: RefObject<HTMLImageElement | null>;
  faceElRef: RefObject<HTMLDivElement | null>;
  /** false while mounted early and hidden: time holds at 0, the feed stays */
  armed?: boolean;
  /** extra uniforms each frame */
  onFrame?: (gl: WebGLRenderingContext, u: (n: string) => WebGLUniformLocation | null, t: number) => void;
};

export function useLensGL({ frag, faceRef, R, M, live, videoRef, mirrorRef, faceElRef, onFrame, armed = true }: Opts) {
  const ref = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef(onFrame);
  const liveRef = useRef(live);
  const armedRef = useRef(armed);
  useEffect(() => {
    frameRef.current = onFrame;
    liveRef.current = live;
    armedRef.current = armed;
  });

  // the raw feed stays hidden while this scan runs (not while it waits)
  useEffect(() => {
    const el = faceElRef.current;
    if (!el || !armed) return;
    el.style.visibility = "hidden";
    return () => {
      el.style.visibility = "";
    };
  }, [faceElRef, armed]);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const gl = cv.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn("[lens-gl]", gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, LENS_COMMON + frag));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([200, 200, 200, 255]));
    const U: Record<string, WebGLUniformLocation | null> = {};
    const u = (n: string) => (n in U ? U[n] : (U[n] = gl.getUniformLocation(prog, n)));

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const side = 2 * (R + M);
    cv.width = cv.height = Math.round(side * dpr);
    gl.viewport(0, 0, cv.width, cv.height);
    const S = 2 * (R + PAD);
    let stillUp = false;
    let raf = 0;
    let t0 = performance.now();
    const box = [0, 0, 0.5, 0.62];
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      // waiting hidden: the shader still draws (so it is compiled and warm)
      // but its clock holds at 0 until the scan shows
      if (!armedRef.current) t0 = now;
      const t = (now - t0) / 1000;
      // the picture: the live webcam, or the still when the camera is off
      const v = videoRef.current;
      const img = mirrorRef.current;
      let w = 0;
      let h = 0;
      let k = 1;
      let mirror = 0;
      if (liveRef.current && v && v.readyState >= 2 && v.videoWidth) {
        w = v.videoWidth;
        h = v.videoHeight;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v);
        k = Math.max(S / w, S / h);
        mirror = 1;
      } else if (img && img.complete && img.naturalWidth) {
        w = img.naturalWidth;
        h = img.naturalHeight;
        if (!stillUp) {
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
          stillUp = true;
        }
        // the still sits at 1.4x in the lens, like its CSS
        k = 1.4 * Math.max(S / w, S / h);
      }
      // the face box, eased, in lens units
      const f = faceRef.current;
      if (f?.present && f.pts && f.pts.length) {
        let x0 = 1e9;
        let x1 = -1e9;
        let y0 = 1e9;
        let y1 = -1e9;
        for (const p of f.pts) {
          if (p.x < x0) x0 = p.x;
          if (p.x > x1) x1 = p.x;
          if (p.y < y0) y0 = p.y;
          if (p.y > y1) y1 = p.y;
        }
        const target = [((x0 + x1) / 2 - R) / R, ((y0 + y1) / 2 - R) / R, (x1 - x0) / 2 / R, (y1 - y0) / 2 / R];
        for (let i = 0; i < 4; i++) box[i] += (target[i] - box[i]) * 0.25;
      }
      gl.uniform2f(u("uRes"), cv.width, cv.height);
      gl.uniform1f(u("uDpr"), dpr);
      gl.uniform1f(u("uR"), R * dpr);
      gl.uniform1f(u("uTime"), t);
      gl.uniform1i(u("uCam"), 0);
      gl.uniform2f(u("uCamSize"), w || 1, h || 1);
      gl.uniform1f(u("uK"), k);
      gl.uniform1f(u("uMirror"), mirror);
      gl.uniform1f(u("uS"), S);
      gl.uniform4f(u("uFace"), box[0], box[1], box[2], box[3]);
      gl.uniform1f(u("uHas"), f?.present ? 1 : 0);
      frameRef.current?.(gl, u, t);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [frag, R, M, faceRef, videoRef, mirrorRef]);

  return ref;
}

/** a lens scan's canvas, sized to the overlay */
export function LensCanvas({ canvasRef, R, M }: { canvasRef: RefObject<HTMLCanvasElement | null>; R: number; M: number }) {
  const side = 2 * (R + M);
  return <canvas ref={canvasRef} style={{ display: "block", width: side, height: side }} aria-hidden />;
}

/** done after `secs` of scanning, counting only while a face is found when live */
export function useScanClock(faceRef: RefObject<Face>, live: boolean, secs: number, onDone: () => void, armed = true) {
  const fired = useRef(false);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });
  useEffect(() => {
    let acc = 0;
    let prev = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      if (!armed) return;
      if (!live || faceRef.current?.present) acc += dt;
      if (acc >= secs && !fired.current) {
        fired.current = true;
        doneRef.current();
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [faceRef, live, secs, armed]);
}
