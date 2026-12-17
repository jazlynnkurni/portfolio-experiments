"use client";

// Scan 9, Topographic: your face as a contour map, thin olive lines where the
// light on your face is level, every fifth line a little heavier, drawn in
// level by level and drifting very slowly while it reads you.

import { LensCanvas, useLensGL, useScanClock } from "./lensGL";
import type { ScanProps } from "./shared";

const FRAG = `
const vec3 OLIVE = vec3(0.333, 0.420, 0.184);
// a dense 5x5 box blur: the sparse ring blur aliases the full size camera
// texture into pixel noise, which breaks contours into specks
float L(vec2 p){
  float s = 0.0;
  for (int i = -2; i <= 2; i++)
    for (int j = -2; j <= 2; j++)
      s += lum(cam(p + vec2(float(i), float(j)) * 0.016));
  return ss(0.06, 0.92, s / 25.0);
}
void main(){
  vec2 p = lensP();
  float r = length(p);
  float edge = ss(1.0, 1.0 - 1.5/uR, r);
  if (edge <= 0.0) { gl_FragColor = vec4(0.0); return; }
  float t = uTime;
  const float N = 12.0;
  float e = 0.02;
  float l0 = L(p);
  float lx = L(p + vec2(e, 0.0));
  float ly = L(p + vec2(0.0, e));
  float g = length(vec2(lx - l0, ly - l0)) / e;
  float f = l0 * N + t * 0.12;
  float k = floor(f + 0.5);
  // true distance to the nearest level, in lens units
  float dist = abs(f - k) / max(g * N, 1e-3);
  float major = step(0.5, 1.0 - step(0.5, mod(k, 5.0)));
  float w = (major > 0.5 ? 1.15 : 0.6) * uDpr / uR;
  // where the picture is nearly flat a level smears into specks, so it fades
  float line = ss(w + 1.0/uR, w, dist) * ss(0.5, 1.6, g);
  // drawn in level by level, light to dark
  float shown = ss(0.0, 2.6, t) * (N + 2.0);
  line *= ss(N - shown, N - shown + 1.5, k);
  vec3 col = mix(vec3(1.0), OLIVE, line * (major > 0.5 ? 1.0 : 0.75));
  float hair = ss(1.0 - 2.0/uR, 1.0 - 1.0/uR, r);
  col = mix(col, col * 0.9, hair);
  gl_FragColor = vec4(col, 1.0) * edge;
}
`;

export default function Topographic({ faceRef, R, M, live, videoRef, mirrorRef, faceElRef, onDone }: ScanProps) {
  const ref = useLensGL({ frag: FRAG, faceRef, R, M, live, videoRef, mirrorRef, faceElRef });
  useScanClock(faceRef, live, 4.8, onDone);
  return <LensCanvas canvasRef={ref} R={R} M={M} />;
}
