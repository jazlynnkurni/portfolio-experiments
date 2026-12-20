"use client";

// Scan 6, Crystal ball: no camera screen. Your face is seen through the clear
// glass orb of the cover, magnified in the middle and pressed toward the rim
// like a real glass ball, a little colour split at the edge, the cover's blue
// rim and highlight on top. It surfaces out of the frost, and a slow band of
// light passes over the glass while it reads you.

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
  // into the glass: magnified at the centre, compressed toward the rim
  float rr = min(r, 0.999);
  float z = sqrt(1.0 - rr*rr);
  float k = mix(0.58, 1.35, 1.0 - z);
  vec2 q = p * k;
  // it surfaces out of the frost
  float clear = ss(0.0, 1.1, t);
  float bl = mix(0.14, 0.0, clear);
  vec3 col;
  if (bl > 0.002) col = camBlur(q, bl);
  else {
    float ab = 0.025 * r * r;
    col = vec3(cam(q * (1.0 + ab)).r, cam(q).g, cam(q * (1.0 - ab)).b);
  }
  // soft, a little cool, lifted like seen through glass
  float l = lum(col);
  col = mix(vec3(l), col, 0.82);
  col = col * 0.84 + vec3(0.11, 0.12, 0.15);
  col = mix(vec3(0.93, 0.95, 0.99), col, clear);
  // the glass bends the light at the edge
  float fres = pow(1.0 - z, 2.4);
  col = mix(col, vec3(0.88, 0.91, 1.0), fres * 0.55);
  // the reading: a slow band of light across the glass
  float band = fract(t * 0.42) * 3.2 - 1.6;
  float sweep = ss(0.22, 0.0, abs(dot(p, normalize(vec2(0.8, 0.6))) - band));
  col = mix(col, vec3(1.0), sweep * 0.22);
  // fine frost grain stays in the glass
  col += (hash12(floor(gl_FragCoord.xy / uDpr)) - 0.5) * 0.035;
  vec4 o = vec4(clamp(col, 0.0, 1.0), 1.0);
  gl_FragColor = glassTop(o, p, r) * edge;
}
`;

export default function CrystalBall({ faceRef, R, M, live, videoRef, mirrorRef, faceElRef, onDone }: ScanProps) {
  const ref = useLensGL({ frag: FRAG, faceRef, R, M, live, videoRef, mirrorRef, faceElRef });
  useScanClock(faceRef, live, 4.5, onDone);
  return <LensCanvas canvasRef={ref} R={R} M={M} />;
}
