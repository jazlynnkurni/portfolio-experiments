// Sepia skyline (now in natural night colour): midtown at night from across
// the Hudson. Composition from a sepia photo; colour from how the city really
// looks at night. A dense lit cluster on the left, the Empire State Building's
// floodlit crown and spire at the centre, a tower crowned with a glowing orb
// right of it, a lit spire far right, a string of waterfront lamps, and a
// near-black river with reflection columns.
//
// Built the way fara builds her San Francisco, refined by the Jaz session's
// review: towers are window grids (lit floors, dark floors), most lights stay
// tiny points painted here, and only the brightest (floodlit crowns, waterfront
// lamps, piers) are written into alpha for lights.ts to draw as lens discs.
// Red appears only as a few slow-blinking aviation beacons; no saturated blue.
// Frame 2 : 1 (x 0..2, y 0..1, y up). Positions from the 609 x 306 reference:
// x = px / 306, y = 1 - py / 306.

export const VERT = /* glsl */ `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

export const FRAG = /* glsl */ `
precision highp float;

uniform vec2  uRes;
uniform float uTime;
uniform float uLight;   // how bright the city burns, 1 default
uniform float uWater;   // how much the water moves, 1 default
uniform float uWaterT;  // water clock

#define AR 2.0
#define CX 1.0

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

const mat2 M2 = mat2(0.80, 0.60, -0.60, 0.80);
float fbm3(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise(p);
    p = M2 * p * 2.03 + 17.1;
    a *= 0.5;
  }
  return s / 0.875;
}

vec3 screen(vec3 a, vec3 b) {
  return 1.0 - (1.0 - clamp(a, 0.0, 1.0)) * (1.0 - clamp(b, 0.0, 1.0));
}

// towers left to right: x0, x1, top, how lit (0..1), glowing facade (0..1)
void tower(int i, out float x0, out float x1, out float top, out float lit, out float face) {
  face = 0.0;
  if (i == 0)       { x0 = 0.00; x1 = 0.12; top = 0.64; lit = 0.50; }
  else if (i == 1)  { x0 = 0.12; x1 = 0.20; top = 0.62; lit = 0.45; }
  else if (i == 2)  { x0 = 0.21; x1 = 0.34; top = 0.72; lit = 0.80; face = 0.8; }   // the bright-faced tower
  else if (i == 3)  { x0 = 0.34; x1 = 0.42; top = 0.755; lit = 0.65; }
  else if (i == 4)  { x0 = 0.42; x1 = 0.52; top = 0.765; lit = 0.60; }
  else if (i == 5)  { x0 = 0.52; x1 = 0.57; top = 0.51; lit = 0.50; }
  else if (i == 6)  { x0 = 0.58; x1 = 0.68; top = 0.55; lit = 0.55; }
  else if (i == 7)  { x0 = 0.95; x1 = 1.03; top = 0.64; lit = 0.70; }               // Empire State, body
  else if (i == 8)  { x0 = 1.03; x1 = 1.26; top = 0.52; lit = 0.55; }
  else if (i == 9)  { x0 = 1.26; x1 = 1.36; top = 0.62; lit = 0.60; }               // the orb tower
  else if (i == 10) { x0 = 1.36; x1 = 1.54; top = 0.45; lit = 0.50; }
  else if (i == 11) { x0 = 1.55; x1 = 1.62; top = 0.54; lit = 0.60; }
  else if (i == 12) { x0 = 1.68; x1 = 1.88; top = 0.42; lit = 0.55; }
  else              { x0 = 1.89; x1 = 1.94; top = 0.53; lit = 0.70; face = 0.5; }    // the lit spire, far right
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float sa = uRes.x / uRes.y;
  vec2 p;
  if (sa > AR) p = vec2(uv.x * AR, 0.5 + (uv.y - 0.5) * AR / sa);
  else p = vec2(CX + (uv.x - 0.5) * sa, uv.y);
  float t = uTime;
  float wt = uWaterT;
  float L = clamp(uLight, 0.0, 1.8);
  float W = uWater;
  float lightMap = 0.0;   // only the brightest lights: these become lens discs

  // ------------------------------------------------ the night sky: navy above, a dull warm skyglow low down
  vec3 col = mix(vec3(0.078, 0.110, 0.200), vec3(0.039, 0.067, 0.141), smoothstep(0.62, 1.0, p.y));   // #141c33 to #0a1124
  col = mix(col, vec3(0.227, 0.188, 0.212), smoothstep(0.66, 0.46, p.y));                            // #3a3036 skyglow
  col = mix(col, vec3(0.290, 0.231, 0.188), smoothstep(0.54, 0.42, p.y) * 0.7);                      // #4a3b30 just above the roofs
  float cloud = fbm3(vec2(p.x * 1.6 - t * 0.004, p.y * 9.0));
  col = mix(col, vec3(0.173, 0.165, 0.200), smoothstep(0.55, 0.75, cloud) * smoothstep(0.55, 0.66, p.y) * smoothstep(0.86, 0.70, p.y) * 0.7);   // #2c2a33 cloud undersides

  // window light: warm interiors, cool office white, pale amber, dim half-lit
  // (the share of each follows a real night photo)
  // ------------------------------------------------ the low band of buildings
  float baseTop = 0.36 + 0.06 * vnoise(vec2(p.x * 22.0, 2.0)) + 0.04 * vnoise(vec2(p.x * 7.0, 5.0));
  float base = smoothstep(baseTop + 0.004, baseTop - 0.004, p.y);
  col = mix(col, vec3(0.071, 0.086, 0.125), base);                                                     // #121620
  vec2 bg = vec2(p.x * 150.0, p.y * 110.0);
  vec2 bid = floor(bg);
  vec2 bf = fract(bg);
  float bOn = step(0.62, hash12(bid)) * step(0.3, bf.x) * step(bf.x, 0.75) * step(0.3, bf.y) * step(bf.y, 0.75) * base;
  float bh = hash12(bid + 9.0);
  vec3 bwc = bh < 0.5 ? vec3(1.0, 0.851, 0.627) : (bh < 0.75 ? vec3(0.902, 0.929, 0.961) : (bh < 0.9 ? vec3(0.957, 0.761, 0.486) : vec3(0.553, 0.592, 0.639)));
  col = mix(col, bwc * (0.72 + 0.45 * L), bOn * smoothstep(0.14, 0.26, p.y));

  // ------------------------------------------------ the towers: grids of lit and unlit floors
  for (int i = 0; i < 14; i++) {
    float x0, x1, top, lit, face;
    tower(i, x0, x1, top, lit, face);
    float inT = step(x0, p.x) * step(p.x, x1) * step(p.y, top);
    if (inT <= 0.0) continue;
    col = mix(col, vec3(0.051, 0.067, 0.098), inT);                                                      // #0d1119
    vec2 g = vec2((p.x - x0) * 150.0, p.y * 115.0);
    vec2 id = floor(g);
    vec2 f = fract(g);
    float floorLit = step(0.30, hash12(vec2(id.y, float(i) * 3.0)));                                      // whole floors on or off
    float on = floorLit * step(1.0 - lit, hash12(id + float(i) * 7.0));
    float box = step(0.25, f.x) * step(f.x, 0.75) * step(0.28, f.y) * step(f.y, 0.72);
    float wh = hash12(id + float(i) * 5.0 + 1.0);
    vec3 wc = wh < 0.5 ? vec3(1.0, 0.851, 0.627) : (wh < 0.75 ? vec3(0.902, 0.929, 0.961) : (wh < 0.9 ? vec3(0.957, 0.761, 0.486) : vec3(0.553, 0.592, 0.639)));
    col = mix(col, wc * (0.72 + 0.45 * L), on * box * inT);
    // a floodlit facade glows softly as well as its windows
    col = screen(col, vec3(0.949, 0.824, 0.604) * face * smoothstep(top - 0.35, top - 0.02, p.y) * 0.35 * L * inT);
    // floodlit crowns: the Empire State, the two flat-topped towers at left, the far-right spire
    float floodlit = (i == 3 || i == 4 || i == 13) ? 1.0 : 0.0;
    float crownBand = smoothstep(top - 0.030, top - 0.008, p.y) * floodlit * inT;
    col = mix(col, vec3(1.0, 0.953, 0.863) * (0.6 + 0.45 * L), crownBand);                               // #fff3dc
    lightMap = max(lightMap, crownBand * 0.9);
    // the brightest few windows also become discs
    lightMap = max(lightMap, on * box * inT * step(0.965, hash12(id + float(i) * 11.0)) * 0.55);
  }

  // the Empire State Building: floodlit stepped crown, a needle spire
  float esbX = abs(p.x - 0.99);
  float crown = smoothstep(0.003, -0.003, esbX - mix(0.030, 0.008, smoothstep(0.64, 0.74, p.y))) * step(0.64, p.y) * step(p.y, 0.745);
  float spire = smoothstep(0.003, 0.0, esbX) * step(0.745, p.y) * step(p.y, 0.91);
  col = mix(col, vec3(1.0, 0.953, 0.863) * (0.6 + 0.45 * L), crown);
  col = mix(col, vec3(0.30, 0.31, 0.36), spire);
  lightMap = max(lightMap, crown);
  // a soft halo round each floodlit crown
  float halo = smoothstep(0.09, 0.0, length((p - vec2(0.99, 0.69)) * vec2(1.0, 1.3)))
             + smoothstep(0.06, 0.0, length(p - vec2(0.38, 0.75))) + smoothstep(0.06, 0.0, length(p - vec2(0.47, 0.76)))
             + smoothstep(0.05, 0.0, length(p - vec2(1.915, 0.59)));
  col = screen(col, vec3(0.949, 0.824, 0.604) * halo * 0.16 * L);                                        // #f2d29a halo
  // the orb tower's glowing top and a lower orb; the far-right spire
  float orb1 = smoothstep(0.020, 0.0, length(p - vec2(1.31, 0.63)));
  float orb2 = smoothstep(0.016, 0.0, length(p - vec2(1.24, 0.48)));
  col = screen(col, vec3(1.0, 0.953, 0.863) * (orb1 + orb2) * (0.6 + 0.4 * L));
  lightMap = max(lightMap, max(orb1, orb2));
  float spireR = smoothstep(0.003, -0.003, abs(p.x - 1.915) - 0.012 * smoothstep(0.62, 0.53, p.y)) * step(0.53, p.y) * step(p.y, 0.63);
  col = mix(col, vec3(1.0, 0.953, 0.863) * (0.6 + 0.45 * L), spireR);
  lightMap = max(lightMap, spireR);
  float ant = smoothstep(0.0025, 0.0, abs(p.x - 0.28)) * step(0.72, p.y) * step(p.y, 0.87);
  col = mix(col, vec3(0.16, 0.17, 0.21), ant);

  // aviation beacons: tiny red points on the tallest tops, blinking slowly
  // (about 30 a minute), each on its own phase
  vec2 bc[5];
  bc[0] = vec2(0.99, 0.912); bc[1] = vec2(0.28, 0.872); bc[2] = vec2(1.31, 0.655); bc[3] = vec2(0.47, 0.770); bc[4] = vec2(1.915, 0.632);
  for (int i = 0; i < 5; i++) {
    float blink = smoothstep(0.55, 0.85, sin(t * 3.14159 + float(i) * 1.9));
    float b = smoothstep(0.006, 0.0, length(p - bc[i])) * blink;
    col = screen(col, vec3(1.0, 0.169, 0.122) * b * 0.9);                                              // #ff2b1f
  }

  // ------------------------------------------------ the waterfront: a dense string of small lamps
  float rowY = 0.150 + 0.012 * sin(p.x * 3.0);
  vec2 lg = vec2(p.x * 95.0, 0.0);
  float lid = floor(lg.x);
  float lamp = smoothstep(0.0055, 0.0015, length(vec2((fract(lg.x) - 0.5) / 95.0, p.y - rowY - 0.01 * (hash12(vec2(lid, 2.0)) - 0.5)))) * step(p.x, 1.48);
  float pier = 0.0;
  for (int i = 0; i < 4; i++) {
    float px = i == 0 ? 0.20 : (i == 1 ? 0.56 : (i == 2 ? 0.88 : 1.30));
    pier = max(pier, smoothstep(0.08, 0.0, abs(p.x - px)) * smoothstep(0.05, 0.0, abs(p.y - rowY)));
  }
  vec3 lampC = step(0.90, hash12(vec2(lid, 7.0))) > 0.5 ? vec3(1.0, 0.604, 0.239) : vec3(1.0, 0.843, 0.639);   // sodium #ff9a3d 10%, LED #ffd7a3 90%
  col = screen(col, lampC * lamp * (0.8 + 0.4 * L));
  col = screen(col, vec3(1.0, 0.843, 0.639) * pier * 0.25 * L);
  // the lamps are tiny, so the disc map covers their whole row (brightest at the piers)
  float lampRow = smoothstep(0.030, 0.0, abs(p.y - rowY)) * step(p.x, 1.48);
  lightMap = max(lightMap, lampRow * (0.55 + 0.45 * pier) * 0.95);
  // the dark shore line the lamps stand on
  col = mix(col, vec3(0.03, 0.035, 0.05), smoothstep(0.004, 0.0, abs(p.y - 0.122)) * 0.8 * step(p.x, 1.48));

  // ------------------------------------------------ the river: near-black, with reflection columns
  float waterM = smoothstep(0.122, 0.112, p.y);
  vec3 water = vec3(0.024, 0.035, 0.059);                                                              // #06090f
  // what's bright above each x: the lamps, the piers, the crowns and orbs
  float src = 0.30 * (0.5 + 0.5 * vnoise(vec2(p.x * 40.0, 3.0))) * step(p.x, 1.48)
            + 0.9 * smoothstep(0.05, 0.0, abs(p.x - 0.99)) + 0.6 * smoothstep(0.04, 0.0, abs(p.x - 1.31))
            + 0.5 * (smoothstep(0.06, 0.0, abs(p.x - 0.38)) + smoothstep(0.06, 0.0, abs(p.x - 0.47)));
  for (int i = 0; i < 4; i++) {
    float px = i == 0 ? 0.20 : (i == 1 ? 0.56 : (i == 2 ? 0.88 : 1.30));
    src += 0.7 * smoothstep(0.05, 0.0, abs(p.x - px));
  }
  // vertical columns broken into horizontal dashes by the ripples, brightest and longest at the shore
  float dashes = smoothstep(0.45, 0.70, vnoise(vec2(p.x * 70.0, p.y * 260.0 + wt * 2.0 * W)) * vnoise(vec2(p.x * 25.0 + 3.0, p.y * 90.0 - wt * 0.8 * W)) * 1.6);
  float nearShore = smoothstep(0.0, 0.11, p.y);
  float refl = clamp(src, 0.0, 1.4) * dashes * mix(0.25, 1.0, nearShore);
  vec3 reflC = mix(vec3(0.780, 0.604, 0.369), vec3(0.549, 0.616, 0.706), step(0.85, vnoise(vec2(p.x * 8.0, 1.0))));   // #c79a5e, sometimes #8c9db4
  water = screen(water, reflC * refl * 0.85 * (0.6 + 0.4 * L));
  col = mix(col, water, waterM);
  // the dark boat or pier mass at the lower right
  float pierMass = smoothstep(0.004, -0.004, max(p.y - 0.15 + 0.03 * smoothstep(1.50, 1.98, p.x), 1.49 - p.x)) * step(0.02, p.y);
  col = mix(col, vec3(0.02, 0.025, 0.04), pierMass);
  lightMap *= 1.0 - pierMass;

  // ------------------------------------------------ grade: a natural night photo, gentle vignette
  float vig = smoothstep(1.4, 0.35, length((uv - 0.5) * vec2(1.5, 1.0)));
  col *= mix(0.70, 1.0, vig);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), clamp(lightMap * (0.6 + 0.4 * min(L, 1.4)), 0.0, 1.0));
}
`;
