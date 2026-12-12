// The first painting: a swimmer arched backwards underwater, seen from below.
// Head thrown back at the upper left with black hair hanging down-left, the
// near arm trailing to an open hand at the left edge, a black swimsuit across
// the top, one broad foreshortened thigh sweeping to the bottom and the far
// leg leaving the right edge. A crisp net of caustic light lies over her skin
// and the pool floor; the surface above is peach sun patches cut by navy
// ripple strokes; soft vertical bands of light fall through the blue.
// Frame 3 : 4 (x 0..0.75, y 0..1, y up).

import { COMMON } from "./common";

export const FRAG_UNDER =
  COMMON +
  /* glsl */ `
// her skin as one distance field (limbs, shoulder, neck), so shading can ask
// which way its edges face
float skinField(vec2 p) {
  // near arm: from the shoulder, a slight bend at the elbow, to the wrist
  float arm = min(sdLimb(p, vec2(0.272, 0.842), vec2(0.128, 0.612), 0.040, 0.028),
                  sdLimb(p, vec2(0.128, 0.612), vec2(0.034, 0.478), 0.028, 0.019));
  // an open hand: palm and three fingers hanging down
  float hand = sdEllipse(p, vec2(0.022, 0.452), vec2(0.020, 0.030), 0.35);
  hand = min(hand, sdLimb(p, vec2(0.012, 0.440), vec2(0.000, 0.395), 0.007, 0.005));
  hand = min(hand, sdLimb(p, vec2(0.024, 0.432), vec2(0.020, 0.385), 0.007, 0.005));
  hand = min(hand, sdLimb(p, vec2(0.036, 0.438), vec2(0.040, 0.398), 0.006, 0.004));
  float shoulder = sdEllipse(p, vec2(0.288, 0.852), vec2(0.052, 0.036), -0.6);
  float neck = sdLimb(p, vec2(0.272, 0.872), vec2(0.246, 0.908), 0.030, 0.030);
  // far leg: a wide thigh leaving the right edge
  float legF = sdLimb(p, vec2(0.600, 0.730), vec2(0.820, 0.500), 0.085, 0.110);
  return min(min(min(arm, hand), shoulder), min(neck, legF));
}

// the near leg on its own: drawn over the swimsuit so the suit's leg opening
// scoops around it. A broad thigh tapering on a curve to the knee, then the
// shin coming toward us off the bottom.
float nearLeg(vec2 p) {
  float thigh = sdLimb(p, vec2(0.470, 0.745), vec2(0.548, 0.400), 0.102, 0.058);
  float shin = sdLimb(p, vec2(0.548, 0.400), vec2(0.575, -0.030), 0.058, 0.046);
  return smin(thigh, shin, 0.03);
}

void main() {
  vec2 uv;
  vec2 p = framePoint(uv);
  float t = uTime;
  float wt = uWaterT;
  float W = uWater;
  float L = clamp(uLight, 0.0, 1.8);
  vec2 bp = p + (vec2(vnoise(p * 60.0), vnoise(p * 60.0 + 7.0)) - 0.5) * 0.0025;

  // ------------------------------------------------ the water body
  vec3 col = vec3(0.16, 0.50, 0.82);
  // soft vertical bands: darker streaks and paler rays falling from above
  float streak = fbm3(vec2(bp.x * 9.0 + 0.6 * fbm3(bp * 2.0), bp.y * 0.35 - wt * 0.012));
  col = mix(col, vec3(0.07, 0.31, 0.67), smoothstep(0.52, 0.66, streak) * 0.8);
  col = mix(col, vec3(0.46, 0.73, 0.92), smoothstep(0.42, 0.30, streak) * 0.45 * smoothstep(0.30, 0.80, bp.y));

  // ------------------------------------------------ the surface from below
  // angular peach sun patches cut by dark navy ripple strokes and swirls
  float surfEdge = 0.845 + (fbm3(vec2(bp.x * 7.0, wt * 0.04)) - 0.5) * 0.06;
  float surf = smoothstep(surfEdge - 0.01, surfEdge + 0.01, bp.y);
  vec2 sq = vec2(bp.x * 9.0, bp.y * 18.0);
  float patchE = cellEdge(sq * 0.7 + vec2(wt * 0.25, 0.0) + 1.5 * (vec2(fbm3(sq * 0.3 + wt * 0.05), fbm3(sq * 0.3 + 5.0)) - 0.5), wt * 0.8);
  float peach = smoothstep(0.30, 0.22, patchE);                 // angular cells of sun
  vec3 surfC = mix(vec3(0.42, 0.68, 0.90), vec3(0.95, 0.79, 0.63), peach * (0.75 + 0.25 * min(L, 1.2)));
  surfC = mix(surfC, vec3(1.0, 0.95, 0.88), smoothstep(0.42, 0.30, patchE) * 0.35 * L);
  float swirl = fbm3(sq * 0.8 + vec2(-wt * 0.10, wt * 0.06) + 2.0 * vec2(fbm3(sq * 0.4), fbm3(sq * 0.4 + 9.0)));
  float navy = smoothstep(0.030, 0.012, abs(swirl - 0.52)) + smoothstep(0.05, 0.02, patchE) * 0.5;
  surfC = mix(surfC, vec3(0.08, 0.22, 0.52), clamp(navy, 0.0, 1.0) * 0.85);
  col = mix(col, surfC, surf);
  float glint = peach * surf * 0.25 * L;

  // ------------------------------------------------ the pool floor
  // pale teal-grey cells outlined by cream caustic lines, lightening toward
  // the bottom, with a soft dark shadow at the lower left
  float floorM = smoothstep(0.375, 0.335, bp.y + (fbm3(vec2(bp.x * 5.0, 1.0)) - 0.5) * 0.05);
  vec3 floorC = mix(vec3(0.62, 0.77, 0.77), vec3(0.74, 0.85, 0.83), smoothstep(0.35, 0.0, bp.y));
  floorC *= 0.94 + 0.08 * fbm3(bp * 8.0);
  float fe = cellEdge(bp * vec2(6.0, 11.0) + 0.8 * (vec2(fbm3(bp * 2.0 + wt * 0.04), fbm3(bp * 2.0 + 3.0)) - 0.5), wt * 0.9);
  float floorLines = smoothstep(0.075, 0.045, fe);
  floorC = mix(floorC, vec3(0.97, 0.93, 0.80), floorLines * (0.6 + 0.3 * min(L, 1.3)));
  float shadow = smoothstep(0.03, -0.03, length((bp - vec2(0.15, 0.08)) / vec2(1.7, 0.75)) - 0.13 + (fbm3(bp * 10.0) - 0.5) * 0.06);
  floorC = mix(floorC, vec3(0.38, 0.54, 0.60), shadow * 0.75);
  col = mix(col, floorC, floorM);

  // ------------------------------------------------ the swimmer
  float drift = sin(wt * 0.8) * 0.006 * W;    // hair stirs in the water
  vec2 fp = bp;
  float aa = 0.0016;

  float skinD = skinField(fp);
  float legN = nearLeg(fp);
  // swimsuit: a broad diagonal shape across the top, from just right of the
  // shoulder to the hip, narrowing to the crotch
  float suit = sdEllipse(fp, vec2(0.490, 0.790), vec2(0.215, 0.095), -0.42);
  suit = smin(suit, sdLimb(fp, vec2(0.580, 0.720), vec2(0.700, 0.635), 0.070, 0.028), 0.025);
  suit = max(suit, 0.300 - fp.x - 0.02 * sin(fp.y * 40.0));      // it starts right of the shoulder
  float strap = sdLimb(fp, vec2(0.330, 0.858), vec2(0.288, 0.884), 0.007, 0.006);
  // hair: hanging down and left from the thrown-back head, spiky at the ends
  vec2 hq = rot(0.45) * (fp - vec2(0.222 + drift, 0.830));
  float spikes = 0.030 * pow(abs(sin(hq.x * 62.0 + wt * 0.5 * W)), 3.0) + 0.012 * (vnoise(vec2(hq.x * 35.0, 4.0)) - 0.5);
  float hairW = 0.062 - 0.018 * smoothstep(0.0, 0.08, hq.y);
  float hair = max(abs(hq.x) - hairW, hq.y - 0.085);
  hair = max(hair, -hq.y - 0.080 - spikes);

  // skin: warm tan with a cool grey-blue shadow on the undersides, a crisp
  // net of cream caustic light, and a fine ink contour
  float skinAll = min(skinD, legN);
  float dUp = min(skinField(fp + vec2(0.0, 0.008)), nearLeg(fp + vec2(0.0, 0.008)));
  float underside = clamp((skinAll - dUp) / 0.008, 0.0, 1.0);           // edges that face down
  float edgeBand = smoothstep(-0.022, 0.0, skinAll);
  vec3 skin = vec3(0.85, 0.71, 0.61) * (0.93 + 0.10 * fbm3(fp * 9.0));
  skin = mix(skin, vec3(0.56, 0.60, 0.70), edgeBand * (0.25 + 0.55 * underside));
  float se = cellEdge(fp * vec2(9.0, 7.0) + vec2(3.0, 0.0) + 0.9 * (vec2(fbm3(fp * 2.0 + wt * 0.05), fbm3(fp * 2.0 + 6.0 - wt * 0.04)) - 0.5), wt * 1.1);
  float ribbon = smoothstep(0.075, 0.050, se) * (1.0 - 0.6 * edgeBand * underside);   // painted ribbons, not sparkle
  skin = mix(skin, vec3(0.96, 0.89, 0.80), ribbon * (0.75 + 0.25 * min(L, 1.3)));

  float skinM = smoothstep(aa, -aa, skinD);
  float legM = smoothstep(aa, -aa, legN);
  float suitM = smoothstep(aa, -aa, suit);
  float hairM = smoothstep(aa, -aa, hair);
  float strapM = smoothstep(aa, -aa, strap);

  col = mix(col, wash(skin, skinD, aa), skinM);
  vec3 suitC = mix(vec3(0.05, 0.06, 0.08), vec3(0.12, 0.13, 0.17), fbm3(fp * 14.0));
  suitC = mix(suitC, vec3(0.26, 0.29, 0.34), ribbon * 0.2);
  col = mix(col, wash(suitC, suit, aa), suitM);
  col = mix(col, vec3(0.04, 0.05, 0.07), strapM);
  col = mix(col, wash(skin, legN, aa), legM);
  vec3 hairC = vec3(0.05, 0.06, 0.09) + 0.05 * vnoise(vec2(hq.x * 150.0, hq.y * 12.0));
  col = mix(col, hairC, hairM);

  // ink contour round every part, darker and a touch heavier so the limbs
  // still read through the dots
  float figD = min(min(min(skinD, legN), suit), min(hair, strap));
  float inner = abs(legN);                                   // the leg line crossing the suit
  float ink = smoothstep(0.0030, 0.0008, abs(figD)) + smoothstep(0.0026, 0.0008, inner) * suitM;
  ink = clamp(ink, 0.0, 1.0) * (0.65 + 0.35 * vnoise(fp * 300.0));
  col = mix(col, vec3(0.08, 0.07, 0.08), ink * 0.9);

  col *= 0.80 + 0.22 * min(L, 1.4);
  col = finish(col, p, uv);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), clamp(glint, 0.0, 1.0));
}
`;
