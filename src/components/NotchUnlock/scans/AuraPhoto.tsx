"use client";

// Scan 7, Aura photo: like the instant aura photographs at a fair. Your face
// soft and bright in the middle, and around your head a glow of colour that
// spreads out from you and keeps drifting, magenta, coral, gold, a touch of green,
// the corners washing out to white like an old instant print.

import { LensCanvas, useLensGL, useScanClock } from "./lensGL";
import type { ScanProps } from "./shared";

const FRAG = `
void main(){
  vec2 p = lensP();
  float r = length(p);
  float edge = ss(1.0, 1.0 - 1.5/uR, r);
  if (edge <= 0.0) { gl_FragColor = vec4(0.0); return; }
  float t = uTime;
  vec2 c = uFace.xy;
  vec2 sz = max(uFace.zw, vec2(0.25, 0.3));
  float d = length((p - c) / (sz * 1.08));
  // the face: soft, bright, warm
  vec3 face = camBlur(p, 0.012);
  face = pow(face, vec3(0.85)) * 1.08 + vec3(0.04, 0.02, 0.0);
  float fm = ss(1.25, 0.75, d + 0.08*snoise(p*3.0 + t*0.2));
  // the glow: colour drifting around the head, spreading out from it
  // no angle seam: the field is built from the direction, not the angle
  vec2 dir = normalize(p - c + 1e-4);
  float n = snoise(dir*1.3 + vec2(t*0.16, d*1.2 - t*0.32)) * 0.6 + snoise(p*1.5 + vec2(t*0.1, -t*0.12)) * 0.4;
  float m = clamp(0.5 + 0.55*n + 0.25*dir.y, 0.0, 1.0);
  // the warm ramp of an aura print: magenta, coral, gold, a touch of green
  vec3 glow = mix(vec3(0.86, 0.22, 0.58), vec3(0.98, 0.45, 0.32), ss(0.0, 0.4, m));
  glow = mix(glow, vec3(1.0, 0.78, 0.28), ss(0.38, 0.72, m));
  glow = mix(glow, vec3(0.55, 0.82, 0.45), ss(0.78, 1.0, m) * 0.7);
  glow = mix(glow, vec3(0.42, 0.36, 0.86), ss(0.25, 0.0, m) * 0.5);
  float reach = mix(0.6, 2.4, ss(0.0, 2.2, t));
  float gm = ss(reach, 0.9, d);
  vec3 col = mix(vec3(1.0), glow, gm * 0.92);
  // the face sits in the glow, tinted by it at its edge
  vec3 tinted = 1.0 - (1.0 - face) * (1.0 - glow * 0.35 * ss(0.3, 1.1, d));
  col = mix(col, tinted, fm);
  // the instant print: corners wash out, a little grain
  col = mix(col, vec3(1.0), ss(0.75, 1.0, r) * 0.55);
  col += (hash12(floor(gl_FragCoord.xy / uDpr) + floor(t*12.0)) - 0.5) * 0.05;
  vec4 o = vec4(clamp(col, 0.0, 1.0), 1.0);
  // a hairline at the lens edge, black at 10%
  float hair = ss(1.0 - 2.0/uR, 1.0 - 1.0/uR, r);
  o.rgb = mix(o.rgb, o.rgb * 0.9, hair);
  gl_FragColor = o * edge;
}
`;

export default function AuraPhoto({ faceRef, R, M, live, videoRef, mirrorRef, faceElRef, onDone }: ScanProps) {
  const ref = useLensGL({ frag: FRAG, faceRef, R, M, live, videoRef, mirrorRef, faceElRef });
  useScanClock(faceRef, live, 4.8, onDone);
  return <LensCanvas canvasRef={ref} R={R} M={M} />;
}
