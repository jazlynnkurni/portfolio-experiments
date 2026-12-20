// The second painting: a swimmer floating on her back, seen from above,
// filling the width. Feet at the left edge, one knee bent with the upper foot
// pointing up, arms out (one bent up to a hand near the top, one reaching
// down-left to an open hand), an upturned face with closed eyes, dark hair
// fanned out to the right and down into the water. The water goes from pale
// aqua with fine ripple lines at the top, through cerulean, to deep navy
// swirls at the bottom, in long hard-edged calligraphic strokes. Ragged white
// flecks of sun cluster along her edges, at the lower left and across the
// bottom, and keep off her body.
// Frame 3 : 4 (x 0..0.75, y 0..1, y up).

import { COMMON } from "./common";

export const FRAG_FLOAT =
  COMMON +
  /* glsl */ `
void main() {
  vec2 uv;
  vec2 p = framePoint(uv);
  float t = uTime;
  float wt = uWaterT;
  float W = uWater;
  float L = clamp(uLight, 0.0, 1.8);
  vec2 bp = p + (vec2(vnoise(p * 60.0), vnoise(p * 60.0 + 7.0)) - 0.5) * 0.0025;

  // ------------------------------------------------ the water
  float yb = bp.y;
  vec3 aqua = vec3(0.81, 0.90, 0.93);
  vec3 cer = vec3(0.24, 0.62, 0.83);
  vec3 low = vec3(0.17, 0.52, 0.79);
  vec3 col = mix(low, cer, smoothstep(0.15, 0.50, yb));
  col = mix(col, aqua, smoothstep(0.58, 0.88, yb));
  // long horizontal wavy strokes, laid with a loaded brush: hard edges.
  // The warp grows toward the bottom, so the strokes turn into big swirls.
  float swirlK = mix(2.4, 0.6, smoothstep(0.15, 0.70, yb));
  vec2 rq = vec2(bp.x * 3.6, bp.y * 21.0);
  vec2 rw = vec2(fbm3(rq * vec2(0.6, 0.18) + vec2(wt * 0.07, 0.0)), fbm3(rq * vec2(0.6, 0.18) + vec2(3.0, wt * 0.05))) - 0.5;
  float n = fbm3(rq + swirlK * rw * vec2(2.5, 6.0) + vec2(-wt * 0.10, wt * 0.03));
  float top = smoothstep(0.62, 0.80, yb);
  float bottom = smoothstep(0.38, 0.10, yb);
  // top: only fine thin ripple lines on the pale aqua
  float line = smoothstep(0.012, 0.003, abs(n - 0.56));
  col = mix(col, vec3(0.55, 0.78, 0.88), line * top * 0.9);
  // middle and bottom: solid strokes, cerulean deepening to navy
  float stroke = smoothstep(0.575, 0.590, n) * (1.0 - top);
  col = mix(col, mix(vec3(0.13, 0.48, 0.77), vec3(0.11, 0.37, 0.64), bottom), stroke * 0.92);
  float pale = smoothstep(0.405, 0.390, n) * (1.0 - top) * (1.0 - bottom);
  col = mix(col, vec3(0.50, 0.77, 0.90), pale * 0.6);

  // ------------------------------------------------ the swimmer
  vec2 fp = bp;
  fp.y -= sin(wt * 0.7) * 0.003 * W;          // floating: she rises and settles
  float aa = 0.0016;
  vec2 head = vec2(0.605, 0.430);
  // raised arm: shoulder, a gentle bend at the elbow, the hand near the top
  float armUp = min(sdLimb(fp, vec2(0.540, 0.488), vec2(0.532, 0.575), 0.022, 0.017),
                    sdLimb(fp, vec2(0.532, 0.575), vec2(0.545, 0.648), 0.017, 0.012));
  armUp = min(armUp, sdEllipse(fp, vec2(0.548, 0.660), vec2(0.010, 0.019), 0.15));
  // lower arm: reaching down-left to an open hand
  float armDn = min(sdLimb(fp, vec2(0.520, 0.445), vec2(0.430, 0.352), 0.022, 0.017),
                    sdLimb(fp, vec2(0.430, 0.352), vec2(0.250, 0.255), 0.017, 0.012));
  armDn = min(armDn, sdEllipse(fp, vec2(0.236, 0.247), vec2(0.024, 0.014), -0.45));
  armDn = min(armDn, sdLimb(fp, vec2(0.228, 0.240), vec2(0.208, 0.226), 0.004, 0.003));
  // upper leg: bent at the knee, foot pointing up at the left
  float leg1 = min(sdLimb(fp, vec2(0.350, 0.530), vec2(0.240, 0.600), 0.046, 0.030),
                   sdLimb(fp, vec2(0.240, 0.600), vec2(0.092, 0.636), 0.030, 0.019));
  leg1 = min(leg1, sdEllipse(fp, vec2(0.070, 0.655), vec2(0.013, 0.026), 0.55));
  // lower leg: a slight bend, foot at the left edge
  float leg2 = min(sdLimb(fp, vec2(0.340, 0.482), vec2(0.180, 0.502), 0.046, 0.030),
                   sdLimb(fp, vec2(0.180, 0.502), vec2(0.030, 0.516), 0.030, 0.019));
  leg2 = min(leg2, sdEllipse(fp, vec2(0.012, 0.520), vec2(0.024, 0.012), 0.05));
  float submerged = min(min(armDn, leg1), leg2);
  // torso and swimsuit, charcoal, with the neckline below the warm upper chest
  float torso = sdLimb(fp, vec2(0.520, 0.470), vec2(0.355, 0.505), 0.056, 0.050);
  float chest = sdEllipse(fp, vec2(0.495, 0.468), vec2(0.044, 0.058), 0.1);
  float suit = smin(torso, chest, 0.02);
  float upperChest = sdEllipse(fp, vec2(0.545, 0.462), vec2(0.026, 0.040), 0.15);
  suit = max(suit, -upperChest);
  float strap = sdLimb(fp, vec2(0.520, 0.500), vec2(0.548, 0.492), 0.004, 0.004);
  float neck = sdLimb(fp, vec2(0.560, 0.458), head - vec2(0.010, 0.0), 0.017, 0.016);
  // face: an upturned oval, tilted back
  float face = sdEllipse(fp, head, vec2(0.034, 0.025), 0.40);
  // hair: fanned out to the right and down past the face, spiky ends
  vec2 hq = fp - (head + vec2(0.040, -0.020));
  float ha = atan(hq.y, hq.x);
  float reach = 0.052 + 0.018 * smoothstep(1.2, -0.8, ha) * smoothstep(-2.6, -0.6, ha);   // longer down and to the right
  float hr = reach + 0.020 * pow(abs(sin(ha * 9.0 + wt * 0.35 * W)), 3.0) + 0.010 * (fbm3(vec2(ha * 2.5, 1.0)) - 0.5);
  float hair = length(hq * vec2(0.92, 1.05)) - hr;
  hair = max(hair, -(fp.x - head.x + 0.012));                    // hair lies behind the head, not over the face

  float warmD = min(min(neck, upperChest), face);
  float skinD = min(min(submerged, armUp), warmD);
  float figD = min(min(skinD, suit), min(hair, strap));

  // under water skin goes muted grey-teal; only the face, neck and upper chest
  // stay warm, and the raised arm keeps a touch of warmth
  vec3 skin = vec3(0.65, 0.72, 0.70) * (0.94 + 0.10 * fbm3(fp * 10.0));
  vec3 armC = mix(skin, vec3(0.78, 0.72, 0.66), 0.35);
  vec3 warm = vec3(0.92, 0.76, 0.66) * (0.95 + 0.08 * fbm3(fp * 12.0));
  col = mix(col, vec3(0.06, 0.08, 0.10) + 0.05 * vnoise(vec2(ha * 30.0, length(hq) * 60.0)), smoothstep(aa, -aa, hair));
  col = mix(col, wash(skin, submerged, aa), smoothstep(aa, -aa, submerged));
  col = mix(col, wash(armC, armUp, aa), smoothstep(aa, -aa, armUp));
  vec3 suitC = mix(vec3(0.19, 0.21, 0.25), vec3(0.27, 0.30, 0.35), fbm3(fp * 12.0));
  suitC = mix(suitC, vec3(0.34, 0.40, 0.46), stroke * 0.25 + line * 0.2);   // water lying over it
  col = mix(col, wash(suitC, suit, aa), smoothstep(aa, -aa, suit));
  col = mix(col, wash(warm, warmD, aa), smoothstep(aa, -aa, warmD));
  col = mix(col, vec3(0.12, 0.13, 0.16), smoothstep(aa, -aa, strap));
  // closed eyes: two short ink curves on the upturned face
  vec2 fq = rot(-0.40) * (fp - head);
  float lid = smoothstep(0.0016, 0.0005, abs(fq.y - 0.004 + 38.0 * pow(fq.x + 0.011, 2.0))) * smoothstep(0.008, 0.005, abs(fq.x + 0.011));
  lid = max(lid, smoothstep(0.0016, 0.0005, abs(fq.y - 0.004 + 38.0 * pow(fq.x - 0.009, 2.0))) * smoothstep(0.007, 0.004, abs(fq.x - 0.009)));
  col = mix(col, vec3(0.20, 0.14, 0.14), lid * smoothstep(aa, -aa, face));
  // water lapping over the submerged limbs
  col = mix(col, col * vec3(0.86, 0.95, 1.05), stroke * smoothstep(aa, -aa, submerged) * 0.5);
  // dark ink contour
  float ink = smoothstep(0.0028, 0.0008, abs(figD)) * (0.65 + 0.35 * vnoise(fp * 300.0));
  col = mix(col, vec3(0.10, 0.10, 0.12), ink * 0.85);

  // ------------------------------------------------ white flecks of sun
  // ragged splotches of many sizes, clustered: along her edges, at the lower
  // left and across the bottom, few in the top third, never on her
  float cluster = smoothstep(0.42, 0.70, fbm3(bp * 5.0 + vec2(wt * 0.03, 0.0)));
  float nearBody = exp(-max(figD, 0.0) / 0.035);
  vec2 ll = (bp - vec2(0.18, 0.18)) / vec2(0.22, 0.20);
  float dens = cluster * (0.35 + 0.65 * nearBody) + 0.45 * exp(-dot(ll, ll)) + 0.30 * smoothstep(0.22, 0.0, bp.y);
  dens *= 1.0 - 0.85 * smoothstep(0.62, 0.75, bp.y);
  float flecks = 0.0;
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float sc = 22.0 + 26.0 * fk;                     // big, middling and small flecks
    vec2 gq = bp * sc + vec2(wt * 0.12, -wt * 0.04) * (1.0 + 0.5 * fk);
    vec2 id = floor(gq);
    vec2 f = fract(gq) - 0.5;
    float h1 = hash12(id + fk * 7.0);
    float h2 = hash12(id + fk * 7.0 + 3.1);
    if (h1 > dens * (0.9 - 0.2 * fk)) continue;
    vec2 o = (vec2(h2, hash12(id + 9.0 + fk)) - 0.5) * 0.36;
    float r = (0.06 + 0.26 * h2 * h2) * (1.0 - 0.15 * fk);
    float blob = length((f - o) * vec2(1.0, 1.35)) + (vnoise((f - o) * 7.0 + id * 1.7) - 0.5) * 0.30 * r / 0.2;
    float tw = 0.55 + 0.45 * sin(wt * (1.2 + 2.2 * h1) + h2 * TAU);
    flecks = max(flecks, smoothstep(r, r * 0.75, blob) * smoothstep(0.1, 0.5, tw));
  }
  // a few big blobs, bottom left and bottom centre
  float big1 = length((bp - vec2(0.085, 0.085)) / vec2(1.6, 1.0)) - 0.020 + (fbm3(bp * 60.0) - 0.5) * 0.012;
  float big2 = length((bp - vec2(0.385, 0.045)) / vec2(1.9, 1.0)) - 0.016 + (fbm3(bp * 60.0 + 4.0) - 0.5) * 0.010;
  flecks = max(flecks, smoothstep(0.002, -0.002, min(big1, big2)));
  flecks *= smoothstep(0.0, 0.006, figD);              // keep off her body
  col = mix(col, vec3(1.0, 1.0, 0.99), flecks * (0.75 + 0.25 * min(L, 1.2)));

  col *= 0.82 + 0.20 * min(L, 1.4);
  col = finish(col, p, uv);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), clamp(flecks * 0.75 * L, 0.0, 1.0));
}
`;
