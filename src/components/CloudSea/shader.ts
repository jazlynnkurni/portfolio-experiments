// Cloud sea: surf crashing onto a green headland, pushed through a
// false-colour pattern filter, recreated from a Cosmos clip. The sea is
// calm until pressed: each press sets off a hit there (a column of spray,
// a billowing wall, its collapse, mist and foam). Hovering steers where
// the camera looks; a small handheld shake rides on top. Every tone band
// gets its own colour and its own screen-fixed texture:
//   sky            orange, horizontal stripes (8px period)
//   whitewater     lime and cyan, vertical stripes (7px period)
//   water, shade   cyan with a darker dot grid
//   band edges     red and pink fringe
//   land           dark green, mottled, with red glints where it is wet
// The scene is drawn at a fixed 480 rows so the textures keep the clip's
// pixel scale, then upscaled by the browser.

export const VERT = /* glsl */ `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const FRAG = /* glsl */ `
precision highp float;
uniform vec2 uRes;
uniform float uTime;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = r * p * 2.03 + 11.7;
    a *= 0.5;
  }
  return v;
}

// palette, sampled from the clip
const vec3 ORANGE   = vec3(0.973, 0.635, 0.090); // #f8a217
const vec3 ORANGE_D = vec3(0.835, 0.478, 0.180); // #d57a2e
const vec3 ORANGE_R = vec3(0.957, 0.518, 0.067); // #f48411
const vec3 RED      = vec3(0.910, 0.376, 0.290); // #e8604a
const vec3 PINK     = vec3(0.902, 0.557, 0.631); // #e68ea1
// water and shade in cyan, whitewater in lime
const vec3 LAV      = vec3(0.333, 0.741, 0.765); // #55bdc3
const vec3 LAV_D    = vec3(0.240, 0.533, 0.551); // #55bdc3 at 72%
const vec3 LAV_M    = vec3(0.290, 0.645, 0.665); // #55bdc3 at 87%
const vec3 YEL      = vec3(0.784, 0.831, 0.424); // #c8d46c
const vec3 YEL_H    = vec3(0.784, 0.831, 0.424); // #c8d46c
const vec3 SAGE     = vec3(0.559, 0.786, 0.594); // #c8d46c and #55bdc3, half and half
const vec3 GREEN    = vec3(0.220, 0.282, 0.094); // #384818
const vec3 GREEN_D  = vec3(0.157, 0.220, 0.039); // #28380a
const vec3 GREEN_L  = vec3(0.290, 0.333, 0.133); // #4a5522

// The land, in world space (y up, the frame at rest spans 0..1). The
// near ridge is traced from the clip's first frame: a low tip on the left,
// small bumps along the slope, a saddle, then a big rounded hill on the
// right that reaches the horizon. Tree canopy lumps ride on top.
float ridgeProfile(float x) {
  if (x < 0.275) return 0.299 - (0.275 - x) * 3.0; // the tip drops into the sea
  if (x < 0.300) return mix(0.299, 0.326, (x - 0.275) / 0.025);
  if (x < 0.325) return mix(0.326, 0.326, (x - 0.300) / 0.025);
  if (x < 0.350) return mix(0.326, 0.343, (x - 0.325) / 0.025);
  if (x < 0.375) return mix(0.343, 0.352, (x - 0.350) / 0.025);
  if (x < 0.400) return mix(0.352, 0.361, (x - 0.375) / 0.025);
  if (x < 0.425) return mix(0.361, 0.405, (x - 0.400) / 0.025);
  if (x < 0.450) return mix(0.405, 0.378, (x - 0.425) / 0.025);
  if (x < 0.475) return mix(0.378, 0.431, (x - 0.450) / 0.025);
  if (x < 0.500) return mix(0.431, 0.458, (x - 0.475) / 0.025);
  if (x < 0.525) return mix(0.458, 0.449, (x - 0.500) / 0.025);
  if (x < 0.550) return mix(0.449, 0.458, (x - 0.525) / 0.025);
  if (x < 0.575) return mix(0.458, 0.475, (x - 0.550) / 0.025);
  if (x < 0.600) return mix(0.475, 0.484, (x - 0.575) / 0.025);
  if (x < 0.625) return mix(0.484, 0.502, (x - 0.600) / 0.025);
  if (x < 0.650) return mix(0.502, 0.519, (x - 0.625) / 0.025);
  if (x < 0.675) return mix(0.519, 0.563, (x - 0.650) / 0.025);
  if (x < 0.700) return mix(0.563, 0.590, (x - 0.675) / 0.025);
  if (x < 0.725) return mix(0.590, 0.616, (x - 0.700) / 0.025);
  if (x < 0.750) return mix(0.616, 0.616, (x - 0.725) / 0.025);
  if (x < 0.775) return mix(0.616, 0.598, (x - 0.750) / 0.025);
  if (x < 0.800) return mix(0.598, 0.598, (x - 0.775) / 0.025);
  if (x < 0.825) return mix(0.598, 0.581, (x - 0.800) / 0.025);
  if (x < 0.850) return mix(0.581, 0.581, (x - 0.825) / 0.025);
  if (x < 0.875) return mix(0.581, 0.607, (x - 0.850) / 0.025);
  if (x < 0.900) return mix(0.607, 0.616, (x - 0.875) / 0.025);
  if (x < 0.925) return mix(0.616, 0.625, (x - 0.900) / 0.025);
  if (x < 0.950) return mix(0.625, 0.642, (x - 0.925) / 0.025);
  if (x < 0.975) return mix(0.642, 0.625, (x - 0.950) / 0.025);
  if (x < 1.000) return mix(0.625, 0.651, (x - 0.975) / 0.025);
  if (x < 1.100) return mix(0.651, 0.642, (x - 1.000) / 0.100);
  if (x < 1.250) return mix(0.642, 0.616, (x - 1.100) / 0.150);
  return 0.616;
}

float ridge(float x, float t) {
  // average three samples so the traced corners round off like hills
  float y = (ridgeProfile(x - 0.012) + ridgeProfile(x) + ridgeProfile(x + 0.012)) / 3.0;
  // rounded tree crowns at two sizes, each its own height, many tiny and a
  // few tall, so the edge never reads as a regular scallop
  float c1 = floor(x * 13.0 + 0.3);
  float f1 = fract(x * 13.0 + 0.3) * 2.0 - 1.0;
  float a1 = hash(vec2(c1, 3.7));
  y += 0.022 * a1 * a1 * sqrt(max(1.0 - f1 * f1, 0.0));
  float c2 = floor(x * 31.0);
  float f2 = fract(x * 31.0) * 2.0 - 1.0;
  float a2 = hash(vec2(c2, 9.1));
  y += 0.010 * a2 * a2 * sqrt(max(1.0 - f2 * f2, 0.0));
  y += 0.02 * (fbm(vec2(x * 9.0, 3.1)) - 0.5);
  return y;
}

// a low rock islet out in the water on the left, as in the clip
float shelf(float x) {
  float u = (x - 0.04) / 0.08;
  float y = 0.13 * sqrt(max(1.0 - u * u, 0.0));
  y += 0.02 * (fbm(vec2(x * 30.0, 8.4)) - 0.5);
  return y - 0.02;
}

// ---- one hit, as the clip plays it, set off by a press ----
// tau is the time since the press. The hit rises from where it was
// pressed (never above the far water line).
//   0.0-0.3 s  a narrow column of spray shoots up
//   0.3-0.9 s  it swells into a billowing wall, rolling up and to the left
//   0.9-2.4 s  gravity takes it: the top sinks, the left side first
//   1.0-6.0 s  the spray hangs as horizontal mist streaks in the low sky
//   0.7-4.0 s  the fallen water spreads as a flat foam sheet
//   2.6-4.4 s  foam spills over the near rocks
const int HITS = 6;
uniform vec4 uHits[6]; // x, y in world space, start time, seed

float sprayH(float tau, float k) {
  float hmax = 0.50 + 0.20 * hash(vec2(k, 5.7)); // tall enough to leave the frame
  float rise = hmax * (1.0 - exp(-tau / 0.12)); // shoots up, then slows
  float f = max(tau - 0.9, 0.0);
  return max(rise - 0.24 * f * f, 0.0); // and falls under gravity, by about 2.4 s
}

float sprayW(float tau, float k) {
  return 0.03 + (0.20 + 0.1 * hash(vec2(k, 8.8))) * (1.0 - exp(-tau / 0.75)); // a column first, then a wall
}

float sprayX(float tau, float x0) {
  return x0 - 0.18 * (1.0 - exp(-tau / 0.8)); // the wind carries it left
}

// > 0 inside the spray, 1 and up in its dense core. The spray is a
// billowing cloud: an oval rising from its base, eaten into by noise that
// rolls upward while it climbs and tumbles as it falls.
float spray(vec2 p, float aspect, vec4 hit, float tau) {
  float k = hit.w;
  float h = sprayH(tau, k);
  if (h <= 0.0) return -1.0;
  float w = sprayW(tau, k);
  float xc = sprayX(tau, hit.x);
  // a ragged foot, never a straight line where it leaves the water or rock
  float base = hit.y + 0.06 * (fbm(vec2(p.x * 14.0 * aspect + k, 0.6 * tau)) - 0.5);
  vec2 c = vec2(xc, hit.y + h * 0.5);
  // the sides bulge in and out as billows climb them
  float bulge = fbm(vec2(p.x * 3.0 * aspect, p.y * 9.0 - 1.4 * tau) + k * 5.3);
  vec2 d = (p - c + vec2(0.45 * w * (bulge - 0.5), 0.0)) / vec2(w, h * 0.55 + 0.01);
  // a dome on a column: below its middle it keeps its full width all the
  // way down to the water, so it never floats free
  d.y = max(d.y, 0.0);
  // falling, the left side drops first so the top runs diagonally
  float col = smoothstep(0.9, 2.1, tau);
  d.y += col * 1.3 * clamp((xc + w - p.x) / (2.0 * w), 0.0, 1.0);
  float env = 1.0 - length(d);
  vec2 q = vec2(p.x * aspect, p.y);
  float big = fbm(q * 4.0 + vec2(0.3 * tau + k * 3.1, -1.1 * tau));
  float small = fbm(q * 11.0 + vec2(k * 1.7, -1.8 * tau));
  float dens = env + 0.55 * (big - 0.5) + 0.25 * (small - 0.5);
  // it only rises from its base; below that it fades out into the sea
  return mix(-1.0, dens * 2.2, smoothstep(base - 0.04, base + 0.02, p.y));
}

// mist streaks left hanging in the low sky
float mist(vec2 p, float horizon, vec4 hit, float tau) {
  float amt = smoothstep(0.9, 1.7, tau) * exp(-max(tau - 1.7, 0.0) / 3.5);
  if (amt <= 0.0) return 0.0;
  float band = smoothstep(horizon - 0.02, horizon + 0.03, p.y) * smoothstep(horizon + 0.30, horizon + 0.08, p.y);
  float xc = sprayX(tau, hit.x) - 0.04 * tau;
  float wd = sprayW(tau, hit.w) * 2.2 + 0.12 * tau;
  float dx = (p.x - xc) / wd;
  return amt * band * exp(-dx * dx);
}

// the flat foam sheet the fallen water spreads into, from its base toward
// the camera
float foam(vec2 p, vec4 hit, float tau) {
  float amt = smoothstep(0.7, 1.6, tau) * exp(-max(tau - 2.2, 0.0) / 1.8);
  if (amt <= 0.0) return 0.0;
  float spread = max(tau - 0.7, 0.0);
  float xc = sprayX(tau, hit.x);
  float wd = sprayW(tau, hit.w) + 0.12 * spread;
  float dx = (p.x - xc) / wd;
  float reach = 0.10 + 0.15 * spread;
  float dy = (hit.y + 0.06 - p.y) / reach;
  return amt * exp(-dx * dx) * smoothstep(1.2, 0.3, dy) * step(-0.3, dy);
}

// foam spilling over the near rocks, late in a hit
float runUp(float tau) {
  return smoothstep(2.6, 3.2, tau) * (1.0 - smoothstep(3.3, 4.6, tau));
}

uniform vec2 uCam; // where the viewer is looking, plus the handheld shake

void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 uv = px / uRes;
  float t = uTime;
  float aspect = uRes.x / uRes.y;

  // world position of this pixel: the camera looks where the pointer is
  vec2 s = uv + uCam;

  const float horizon = 0.70;

  // chunky 4px blocks for the edge jitter, like the clip's compression
  // each block wobbles on its own smooth clock, so edges shimmer
  // without ever snapping from one frame to the next
  vec2 blk = floor(px / 4.0);
  float jit = 0.5 * sin(6.2831 * (hash(blk) + t * (0.35 + 0.5 * hash(blk + 7.1))));

  // ---- the hits in play, each set off by a press ----
  float sp = -1.0;
  float ms = 0.0;
  float fm = 0.0;
  float ru = 0.0;
  float foot = horizon - 0.08; // base of the strongest spray here
  bool front = false; // pressed in front of the rock, so it rises over the land
  for (int i = 0; i < HITS; i++) {
    vec4 hit = uHits[i];
    float tau = t - hit.z;
    if (tau < 0.0 || tau > 12.0) continue;
    float d = spray(s, aspect, hit, tau);
    if (d > sp) { sp = d; foot = hit.y; front = hit.y < ridge(hit.x, t) - 0.03; }
    ms = max(ms, mist(s, horizon, hit, tau));
    fm = max(fm, foam(s, hit, tau));
    ru = max(ru, runUp(tau));
  }

  // ---- sky ----
  float rows = mod(px.y, 8.0);
  vec3 sky = rows < 3.0 ? ORANGE : (rows < 5.0 ? ORANGE_R : (rows < 7.0 ? ORANGE_D : ORANGE_R));
  // a few thin streaks always sit low; the mist thickens them into bands
  float cir = fbm(vec2(s.x * 2.4 * aspect - t * 0.05, s.y * 36.0 - t * 0.1));
  float nearH = smoothstep(horizon + 0.20, horizon, s.y);
  float thr = 0.70 - 0.06 * nearH - 0.30 * ms + jit * 0.05;
  if (cir > thr) sky = cir > thr + 0.05 + 0.04 * (1.0 - ms) ? LAV_M : (cir > thr + 0.025 ? PINK : RED);

  // ---- the sea, laid on a plane under the horizon ----
  float below = max(horizon - s.y, 0.002);
  float depth = 0.35 / below;
  vec2 w = vec2((s.x - 0.5) * aspect * depth, depth) * 2.4;
  w += vec2(t * 0.10, t * 0.5); // the swell rolls in toward the camera
  float warp = fbm(w * 0.6 + vec2(t * 0.05, 0.0));
  float sea = fbm(w * vec2(0.9, 0.55) + warp * 1.6);
  float far = smoothstep(0.08, 0.0, below);
  sea = mix(sea, fbm(vec2(s.x * 4.0 * aspect + t * 0.08, s.y * 60.0)), far * 0.7);
  float lit = sea + 0.12 * (fbm(w * 2.2 + 4.0) - 0.5);

  // ---- the land ----
  float r1 = ridge(s.x, t);
  float r2 = shelf(s.x);
  float hillA = smoothstep(0.004, -0.004, s.y - r1);
  float hillB = smoothstep(0.004, -0.004, s.y - r2);
  float hill = max(hillA, hillB);
  float inside = max((r1 - s.y) * hillA, (r2 - s.y) * hillB);

  // the low rocks get washed over in fingers late in each hit
  float fingers = fbm(vec2(s.x * 7.0 * aspect + t * 0.2, s.y * 5.0 - t * 0.6));
  float waterLine = 0.08 + 0.10 * ru + 0.10 * (fingers - 0.5); // a strip of sea in front of the rock
  waterLine += 0.04 * (noise(vec2(s.x * 40.0 * aspect, s.y * 24.0 - t * 0.8)) - 0.5);
  float wet = waterLine - s.y; // > 0 where the water covers the land
  float cover = smoothstep(-0.01, 0.02, wet + jit * 0.02);

  // ---- tone mapping into bands ----
  float billow = horizon - 0.02 + 0.07 * smoothstep(0.35, 0.75, fbm(vec2(s.x * 3.5 * aspect + t * 0.04, 2.0)));
  billow += 0.02 * (noise(vec2(s.x * 30.0 * aspect, t * 0.5)) - 0.5);
  vec3 col;
  float shade = fbm(w * 1.7 + 9.0);
  vec2 d4 = mod(px, 4.0);
  vec3 lavBase = mix(LAV, LAV_M, smoothstep(0.4, 0.6, shade));
  vec3 dots = (d4.x < 1.5 && d4.y < 1.5) ? LAV_D : ((d4.x < 1.5 || d4.y < 1.5) ? mix(lavBase, LAV_D, 0.35) : lavBase);
  float c7 = mod(px.x, 7.0);
  vec3 stripe = c7 < 3.0 ? (c7 < 1.0 ? YEL_H : YEL) : SAGE;

  if (s.y > billow + jit * 0.015) {
    col = sky;
    float rim = s.y - billow;
    if (rim < 0.012 + jit * 0.01) col = jit > 0.1 ? LAV_M : (jit > -0.2 ? PINK : RED);
  } else {
    float v = clamp((lit - 0.30) / 0.36, 0.0, 1.0) + jit * 0.08;
    float glow = smoothstep(0.10, 0.0, billow - s.y);
    v += 0.32 * (1.0 - smoothstep(0.0, horizon, s.y)) - 0.16;
    v += 0.35 * fm; // the fallen spray whitens the water
    v = mix(v, max(0.16, v - 0.3), glow * (1.0 - fm));
    if (v > 0.45) col = stripe;
    else if (v > 0.40) col = mix(dots, SAGE, step(1.5, mod(px.x, 3.0)));
    else col = dots;
    if (abs(v - 0.16) < 0.022) col = jit > 0.15 ? RED : PINK;
    if (v < 0.16) col = mix(col, LAV_M, 0.5);
    float g = fbm(vec2(s.x * 5.0 * aspect + t * 0.05, s.y * 70.0));
    if (glow > 0.3 && g > 0.62 + jit * 0.1) col = g > 0.68 ? RED : ORANGE_R;
  }

  // ---- the spray, over sky and sea, behind the rock ----
  float spv = sp + jit * 0.25;
  vec3 under = col;
  bool sprayHere = spv > -0.10;
  if (sprayHere) {
    float pocket = fbm(vec2(s.x * 9.0 * aspect, s.y * 9.0) + vec2(t * 0.2, -t * 0.4));
    if (spv > 0.30 && pocket > 0.30) col = stripe; // dense, sunlit core
    else if (s.y < foot + 0.02) {} // at its foot it melts into the whitewater
    else if (spv > 0.20) col = mix(dots, SAGE, step(1.5, mod(px.x, 3.0)));
    else if (spv > 0.0) col = dots; // the wide shaded rim
    else {
      // loose red and pink specks around the edge
      float spk = hash(floor(px / 2.0) + 3.3);
      if (spk > 0.55) col = spk > 0.8 ? RED : PINK;
    }
  }

  vec3 sprayCol = col;
  col = front ? under : sprayCol; // behind the rock, the land covers it
  float showHill = hill * (1.0 - step(0.5, cover));
  if (showHill > 0.5) {
    float m = fbm(px * vec2(0.09, 0.12) + s * 30.0);
    vec3 gc = mix(GREEN_D, GREEN, smoothstep(0.30, 0.55, m));
    gc = mix(gc, GREEN_L, smoothstep(0.58, 0.75, m));
    // red and orange glints where the rock is wet, densest at the waterline
    float wetBand = 1.0 - smoothstep(0.0, 0.05 + 0.04 * ru, -wet);
    float spk = hash(floor(px / 2.0));
    if (spk > 1.0 - 0.38 * wetBand) gc = spk > 1.0 - 0.12 * wetBand ? ORANGE_R : RED;
    if (inside < 0.006 + jit * 0.006 || (-wet < 0.008 + jit * 0.01)) gc = mix(LAV_M, RED, step(0.5, spk));
    col = gc;
  }
  if (front && sprayHere) col = sprayCol;

  gl_FragColor = vec4(col, 1.0);
}
`;
