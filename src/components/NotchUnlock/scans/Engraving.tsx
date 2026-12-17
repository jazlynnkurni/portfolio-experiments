"use client";

// Scan 8, Engraving: your face as a line-engraved portrait, like the head
// on a banknote, in ink on white. Fine parallel lines that swell where you
// are darker and bend with the shape of your face, cross-hatched in the
// deepest shadows, printed line by line from the top down.

import { LensCanvas, useLensGL, useScanClock } from "./lensGL";
import type { ScanProps } from "./shared";

const FRAG = `
const vec3 INKC = vec3(0.169, 0.169, 0.165);
const vec3 PAPERC = vec3(0.985, 0.982, 0.972);
float lines(vec2 p, float L, float ang, float sp){
  vec2 dir = vec2(cos(ang), sin(ang));
  float v = dot(p, vec2(-dir.y, dir.x));
  v += 0.035*sin(dot(p, dir)*3.2) + (L - 0.5)*0.05;
  float d = abs(fract(v / sp) - 0.5) * 2.0;
  float th = clamp((1.0 - L)*0.92, 0.0, 0.95);
  float px = 2.2 / (sp * uR);
  return ss(th + px, th - px, d) * step(0.04, th);
}
void main(){
  vec2 p = lensP();
  float r = length(p);
  float edge = ss(1.0, 1.0 - 1.5/uR, r);
  if (edge <= 0.0) { gl_FragColor = vec4(0.0); return; }
  float t = uTime;
  float L = lum(camBlur(p, 0.008));
  L = ss(0.08, 0.88, L);
  float sp = 1.0 / 36.0;
  float ink = lines(p, L, 0.35, sp);
  // cross-hatch in the deepest shadows
  ink = max(ink, lines(p, L + 0.45, -0.75, sp * 1.1) * ss(0.42, 0.2, L));
  // printed from the top down, line by line
  float head = -1.15 + 2.5 * ss(0.0, 3.0, t);
  float row = floor((p.y + 1.0) / (sp * 2.0)) * (sp * 2.0) - 1.0;
  ink *= ss(head, head - 0.08, row);
  vec3 col = mix(PAPERC, INKC, ink);
  // a hairline at the lens edge, black at 10%
  float hair = ss(1.0 - 2.0/uR, 1.0 - 1.0/uR, r);
  col = mix(col, col * 0.9, hair);
  gl_FragColor = vec4(col, 1.0) * edge;
}
`;

export default function Engraving({ faceRef, R, M, live, videoRef, mirrorRef, faceElRef, onDone }: ScanProps) {
  const ref = useLensGL({ frag: FRAG, faceRef, R, M, live, videoRef, mirrorRef, faceElRef });
  useScanClock(faceRef, live, 4.8, onDone);
  return <LensCanvas canvasRef={ref} R={R} M={M} />;
}
