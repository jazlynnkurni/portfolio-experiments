"use client";

// Scan 10, Breath on glass: the lens stays frosted, and only a soft patch the
// shape of your face clears, the way a window clears where you breathe on it,
// with a bright damp edge and a few beads of water. The patch breathes a
// little while it reads you.

import { LensCanvas, useLensGL, useScanClock } from "./lensGL";
import type { ScanProps } from "./shared";

const FRAG = `
vec4 glassTop(vec4 o, vec2 p, float r){
  float rr = min(r, 0.999);
  float z = sqrt(1.0 - rr*rr);
  float fres = pow(1.0 - z, 2.4);
  float ra = clamp(fres*0.6 + ss(0.968, 0.996, r)*0.3, 0.0, 1.0);
  o = o*(1.0 - ra) + vec4(vec3(0.36, 0.50, 0.96)*ra, ra);
  vec2 hp = vec2(p.x, -p.y) - vec2(0.44, 0.53);
  float hl = ss(0.22, 0.02, length(hp * vec2(1.0, 1.2)));
  float cr = ss(0.03, 0.0, abs(length(hp - vec2(-0.03, 0.02)) - 0.17)) * ss(-0.2, 0.15, hp.x - hp.y);
  float bot = ss(0.50, 0.86, r) * ss(-0.15, 0.85, p.y) * (1.0 - ss(0.88, 0.97, r));
  float wa = clamp(hl*0.85 + cr*0.45 + bot*0.45, 0.0, 1.0);
  return o*(1.0 - wa) + vec4(vec3(wa), wa);
}

void main(){
  vec2 p = lensP();
  float r = length(p);
  float edge = ss(1.0, 1.0 - 1.5/uR, r);
  if (edge <= 0.0) { gl_FragColor = vec4(0.0); return; }
  float t = uTime;
  // the frost: what is behind it, heavily blurred, under a white haze
  vec3 behind = camBlur(p, 0.11);
  float grain = 0.55*snoise(p*vec2(60.0, 22.0)) + 0.45*snoise(p*130.0 + 7.0);
  vec3 frost = mix(behind, vec3(0.95, 0.96, 0.99), 0.66) + grain * 0.025;
  // the clear patch, face shaped, opening and breathing
  vec2 c = uFace.xy;
  vec2 sz = max(uFace.zw, vec2(0.25, 0.3));
  float d = length((p - c) / (sz * 1.1)) + 0.1*snoise(p*3.4 + vec2(t*0.25, 0.0));
  float open = ss(0.0, 2.2, t) * (1.0 + 0.05*sin(t*1.7));
  float gr = mix(0.0, 1.05, open);
  float clear = ss(gr, gr - 0.3, d);
  vec3 face = cam(p) * 0.92 + 0.05;
  vec3 col = mix(frost, face, clear);
  // the damp edge and a few beads of water along it
  float rim = ss(0.18, 0.0, abs(d - gr + 0.12)) * step(0.02, open);
  col = mix(col, vec3(1.0), rim * 0.28);
  vec2 cell = floor(p * 26.0);
  vec2 fp = fract(p * 26.0) - 0.5;
  float h = hash12(cell);
  float bead = ss(0.22, 0.12, length(fp - (vec2(hash12(cell + 3.1), hash12(cell + 7.7)) - 0.5) * 0.5));
  bead *= step(0.72, h) * ss(0.25, 0.0, abs(d - gr + 0.05));
  col = mix(col, vec3(1.0), bead * 0.55);
  vec4 o = vec4(clamp(col, 0.0, 1.0), 1.0);
  gl_FragColor = glassTop(o, p, r) * edge;
}
`;

export default function BreathOnGlass({ faceRef, R, M, live, videoRef, mirrorRef, faceElRef, onDone }: ScanProps) {
  const ref = useLensGL({ frag: FRAG, faceRef, R, M, live, videoRef, mirrorRef, faceElRef });
  useScanClock(faceRef, live, 4.8, onDone);
  return <LensCanvas canvasRef={ref} R={R} M={M} />;
}
