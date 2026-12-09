// First pass: one frozen daisy, painted small into a texture for the dot pass.
// Read off her reference photo. A white daisy hangs face down from a stem that
// comes in from the top; we see its underside, a ribbed green-gold disc with a
// dotted rust rim. Clear ice coats the whole head and runs past the petal tips
// into five fat rounded drips full of tiny bubbles. Below it an iced fern leaf
// climbs off a stem that crosses the bottom, also sheathed in ice. Behind it
// all, a defocused olive garden with blurred daisies.
//
// Coordinates: p is centred, y up, in units of the frame height, so the 4:5
// frame spans x -0.4..0.4 and y -0.5..0.5.

export const SCENE_VERT = /* glsl */ `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const FLOWER_FRAG = /* glsl */ `
precision highp float;

uniform vec2 uRes;

#define PI 3.14159265359

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
  return s / 0.9375;
}
float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
float sdSeg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}
float sdCapsule(vec2 p, vec2 a, vec2 b, float r) { return sdSeg(p, a, b) - r; }

// ---------------------------------------------------------------- garden

float blob(vec2 p, vec2 c, vec2 s) {
  vec2 q = (p - c) / s;
  return exp(-dot(q, q));
}

vec3 softDaisy(vec3 col, vec2 p, vec2 c, float R, float blur, vec3 heart, float amt) {
  vec2 q = p - c;
  float r = length(q);
  float a = atan(q.y, q.x);
  float lobes = 0.5 + 0.5 * cos(a * 7.0 + c.x * 10.0);
  float body = smoothstep(R + blur, R - blur, r * (1.0 - 0.18 * lobes));
  col = mix(col, vec3(0.88, 0.9, 0.87), body * amt);
  col = mix(col, heart, smoothstep(R * 0.34 + blur * 0.6, R * 0.34 - blur * 0.6, r) * amt);
  return col;
}

vec3 garden(vec2 p) {
  vec3 dark = vec3(0.25, 0.28, 0.19);
  vec3 mid = vec3(0.43, 0.46, 0.36);
  vec3 light = vec3(0.62, 0.65, 0.6);
  vec3 warm = vec3(0.46, 0.39, 0.26);
  float n1 = fbm(p * 2.2 + 3.0);
  vec3 col = mix(dark, mid, smoothstep(0.3, 0.7, n1));
  col = mix(col, light, smoothstep(0.5, 0.8, fbm(p * 1.6 + 7.0)) * 0.8 * smoothstep(0.15, -0.35, p.x - p.y * 0.4));
  col = mix(col, warm, smoothstep(0.55, 0.85, fbm(p * 2.0 + 11.0)) * 0.55 * smoothstep(-0.1, 0.3, p.x));
  col = mix(col, light * 0.95, smoothstep(0.1, 0.5, p.y) * smoothstep(0.1, -0.3, p.x) * 0.35);

  // blurred stems
  col = mix(col, vec3(0.42, 0.55, 0.3), blob(p, vec2(0.33, 0.05), vec2(0.018, 0.2)) * 0.7);
  col = mix(col, vec3(0.42, 0.55, 0.3), blob(p, vec2(0.38, -0.12), vec2(0.02, 0.12)) * 0.6);
  col = mix(col, vec3(0.38, 0.5, 0.3), blob(p, vec2(-0.33, 0.25), vec2(0.06, 0.015)) * 0.5);

  // blurred daisies around the edges
  col = softDaisy(col, p, vec2(-0.44, 0.44), 0.11, 0.03, vec3(0.82, 0.84, 0.8), 0.85);
  col = softDaisy(col, p, vec2(-0.45, 0.06), 0.09, 0.035, vec3(0.85, 0.86, 0.82), 0.7);
  col = softDaisy(col, p, vec2(-0.32, -0.15), 0.085, 0.02, vec3(0.86, 0.68, 0.18), 0.9);
  col = softDaisy(col, p, vec2(0.39, -0.24), 0.12, 0.03, vec3(0.72, 0.74, 0.5), 0.85);
  col = softDaisy(col, p, vec2(-0.18, 0.46), 0.07, 0.04, vec3(0.8, 0.82, 0.78), 0.4);
  col = softDaisy(col, p, vec2(0.26, -0.47), 0.08, 0.05, vec3(0.8, 0.82, 0.76), 0.45);
  return col;
}

// ---------------------------------------------------------------- shapes

const vec2 DISC = vec2(0.057, 0.322);

// One petal: narrow at the disc, widest towards the round tip.
float petalSd(vec2 p, vec2 a, vec2 b, float w, out vec2 uvw) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float L = length(ba);
  vec2 dir = ba / L;
  float h = clamp(dot(pa, dir) / L, 0.0, 1.0);
  float r = w * mix(0.36, 1.0, smoothstep(0.0, 0.72, h));
  float across = dir.x * pa.y - dir.y * pa.x;
  uvw = vec2(h, across / max(r, 1e-4));
  return length(pa - ba * h) - r;
}

// Petals ordered back to front. Back ones sit behind, in shade.
float petalsSd(vec2 p) {
  vec2 u;
  float d = petalSd(p, vec2(0.0, 0.33), vec2(-0.13, 0.335), 0.03, u);
  d = min(d, petalSd(p, vec2(0.12, 0.335), vec2(0.215, 0.315), 0.03, u));
  d = min(d, petalSd(p, vec2(0.05, 0.3), vec2(0.045, 0.13), 0.036, u));
  d = min(d, petalSd(p, vec2(0.12, 0.3), vec2(0.175, 0.15), 0.034, u));
  d = min(d, petalSd(p, vec2(-0.01, 0.29), vec2(-0.155, 0.205), 0.04, u));
  d = min(d, petalSd(p, vec2(0.15, 0.3), vec2(0.225, 0.17), 0.038, u));
  d = min(d, petalSd(p, vec2(0.025, 0.285), vec2(-0.035, 0.1), 0.046, u));
  d = min(d, petalSd(p, vec2(0.095, 0.285), vec2(0.122, 0.105), 0.044, u));
  return d;
}

float stemSd(vec2 p) {
  return min(sdSeg(p, DISC + vec2(0.004, 0.01), vec2(0.05, 0.42)), sdSeg(p, vec2(0.05, 0.42), vec2(0.036, 0.53)));
}

// Fern: a rib climbing from the bottom stem with leaflets off both sides.
float fernSd(vec2 p) {
  float d = sdSeg(p, vec2(0.1, -0.37), vec2(0.06, -0.25));
  d = min(d, sdSeg(p, vec2(0.06, -0.25), vec2(0.02, -0.15)));
  d = min(d, sdSeg(p, vec2(0.02, -0.15), vec2(0.0, -0.07)));
  d = min(d, sdSeg(p, vec2(0.06, -0.25), vec2(-0.03, -0.21)));
  d = min(d, sdSeg(p, vec2(-0.03, -0.21), vec2(-0.07, -0.235)));
  d = min(d, sdSeg(p, vec2(0.045, -0.2), vec2(0.12, -0.16)));
  d = min(d, sdSeg(p, vec2(0.12, -0.16), vec2(0.155, -0.2)));
  d = min(d, sdSeg(p, vec2(0.02, -0.15), vec2(-0.06, -0.12)));
  d = min(d, sdSeg(p, vec2(-0.06, -0.12), vec2(-0.09, -0.15)));
  d = min(d, sdSeg(p, vec2(0.01, -0.11), vec2(0.08, -0.07)));
  d = min(d, sdSeg(p, vec2(0.08, -0.07), vec2(0.11, -0.1)));
  d = min(d, sdSeg(p, vec2(0.075, -0.29), vec2(0.16, -0.26)));
  d = min(d, sdSeg(p, vec2(0.16, -0.26), vec2(0.19, -0.31)));
  d = min(d, sdSeg(p, vec2(0.0, -0.08), vec2(-0.045, -0.05)));
  d = min(d, sdSeg(p, vec2(0.085, -0.32), vec2(0.02, -0.34)));
  return d;
}

float baseY(float x) { return -0.38 - 0.03 * x; }

float iceSd(vec2 p) {
  // the coat over the head, with the drips past the petal tips
  float d = petalsSd(p) - 0.017;
  vec2 q = (p - DISC) / vec2(0.115, 0.07);
  d = smin(d, (length(q) - 1.0) * 0.07, 0.03);
  d = smin(d, sdCapsule(p, vec2(-0.15, 0.2), vec2(-0.152, -0.012), 0.036), 0.04);
  d = smin(d, sdCapsule(p, vec2(-0.04, 0.12), vec2(-0.038, -0.025), 0.047), 0.04);
  d = smin(d, sdCapsule(p, vec2(0.112, 0.13), vec2(0.113, -0.048), 0.044), 0.04);
  d = smin(d, sdCapsule(p, vec2(0.214, 0.2), vec2(0.217, 0.005), 0.039), 0.04);
  d = smin(d, sdCapsule(p, vec2(-0.1, 0.18), vec2(-0.1, 0.13), 0.02), 0.03);
  // the sheath up the stem
  d = smin(d, stemSd(p) - 0.022 - 0.006 * noise(p * 60.0), 0.03);
  d += (noise(p * 38.0) - 0.5) * 0.004;

  // the iced fern
  float f = fernSd(p) - 0.015 - 0.009 * noise(p * 32.0);
  f = smin(f, sdCapsule(p, vec2(0.19, -0.27), vec2(0.19, -0.33), 0.022), 0.03);
  d = min(d, f);

  // the iced stem across the bottom, a few drips hanging off it
  float by = baseY(p.x);
  float s = abs(p.y - by) - 0.032 - 0.007 * noise(vec2(p.x * 30.0, 1.0));
  s = smin(s, sdCapsule(p, vec2(-0.22, baseY(-0.22)), vec2(-0.22, baseY(-0.22) - 0.05), 0.012), 0.02);
  s = smin(s, sdCapsule(p, vec2(0.27, baseY(0.27)), vec2(0.27, baseY(0.27) - 0.035), 0.011), 0.02);
  d = min(d, s);
  return d;
}

// ---------------------------------------------------------------- paint

vec4 petal(vec2 p, vec2 a, vec2 b, float w, float shade, float seed, float px) {
  vec2 u;
  float d = petalSd(p, a, b, w, u);
  float m = 1.0 - smoothstep(-px, px, d);
  if (m <= 0.0) return vec4(0.0);
  float veins = 0.5 + 0.5 * sin(u.y * 20.0 + seed * 3.0 + noise(vec2(u.x * 5.0, seed)) * 2.0);
  vec3 c = vec3(0.97, 0.975, 0.965);
  c *= 0.9 + 0.1 * veins;
  c *= mix(0.74, 1.0, smoothstep(0.0, 0.38, u.x));
  c *= 1.0 - 0.14 * smoothstep(0.45, 1.0, abs(u.y));
  c *= shade;
  return vec4(c, m);
}

vec3 paintPetals(vec3 col, vec2 p, float px) {
  vec4 c;
  c = petal(p, vec2(0.0, 0.33), vec2(-0.13, 0.335), 0.03, 0.8, 1.0, px); col = mix(col, c.rgb, c.a);
  c = petal(p, vec2(0.12, 0.335), vec2(0.215, 0.315), 0.03, 0.82, 2.0, px); col = mix(col, c.rgb, c.a);
  c = petal(p, vec2(0.05, 0.3), vec2(0.045, 0.13), 0.036, 0.8, 3.0, px); col = mix(col, c.rgb, c.a);
  c = petal(p, vec2(0.12, 0.3), vec2(0.175, 0.15), 0.034, 0.82, 4.0, px); col = mix(col, c.rgb, c.a);
  c = petal(p, vec2(-0.01, 0.29), vec2(-0.155, 0.205), 0.04, 0.97, 5.0, px); col = mix(col, c.rgb, c.a);
  c = petal(p, vec2(0.15, 0.3), vec2(0.225, 0.17), 0.038, 0.95, 6.0, px); col = mix(col, c.rgb, c.a);
  c = petal(p, vec2(0.025, 0.285), vec2(-0.035, 0.1), 0.046, 1.0, 7.0, px); col = mix(col, c.rgb, c.a);
  c = petal(p, vec2(0.095, 0.285), vec2(0.122, 0.105), 0.044, 1.0, 8.0, px); col = mix(col, c.rgb, c.a);
  return col;
}

vec3 paintDisc(vec3 col, vec2 p, float px) {
  vec2 q = (p - DISC) / vec2(0.095, 0.052);
  float r = length(q);
  float m = 1.0 - smoothstep(1.0 - px * 14.0, 1.0, r);
  if (m <= 0.0) return col;
  float a = atan(q.y, q.x);
  float ribs = 0.5 + 0.5 * sin(a * 46.0 + noise(q * 6.0) * 1.5);
  vec3 c = mix(vec3(0.84, 0.86, 0.6), vec3(0.6, 0.68, 0.36), ribs * 0.7);
  c = mix(c, vec3(0.55, 0.7, 0.34), smoothstep(0.45, 0.2, r));
  float ring = smoothstep(0.72, 0.8, r) * (1.0 - smoothstep(0.88, 0.94, r));
  c = mix(c, vec3(0.46, 0.33, 0.17), ring * (0.55 + 0.45 * step(0.0, sin(a * 64.0))));
  c = mix(c, vec3(0.92, 0.9, 0.72), smoothstep(0.92, 0.97, r));
  c *= 0.9 + 0.1 * smoothstep(-0.5, 0.5, q.y);
  return mix(col, c, m);
}

vec3 paintGreen(vec3 col, float d, float halfW, float px) {
  float m = 1.0 - smoothstep(halfW - px, halfW + px, d);
  if (m <= 0.0) return col;
  float x = d / halfW;
  vec3 c = mix(vec3(0.62, 0.76, 0.46), vec3(0.34, 0.5, 0.25), smoothstep(0.1, 1.0, x));
  return mix(col, c, m);
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  float px = 1.0 / uRes.y;
  vec3 bg = garden(p);
  vec3 col = bg;

  // ice: what sits behind, pulled inward through the curved surface
  float dI = iceSd(p);
  float e = 0.002;
  vec2 n = vec2(iceSd(p + vec2(e, 0.0)) - iceSd(p - vec2(e, 0.0)), iceSd(p + vec2(0.0, e)) - iceSd(p - vec2(0.0, e)));
  n = dot(n, n) > 1e-10 ? normalize(n) : vec2(0.0, 1.0);
  float inIce = 1.0 - smoothstep(-px, px, dI);
  float depth = max(-dI, 0.0);
  if (inIce > 0.0) {
    float edge = 1.0 - smoothstep(0.0, 0.03, depth);
    vec3 seen = garden(p - n * 0.04 * edge + vec2(0.0, 0.02));
    seen = seen * 0.9 + 0.025;
    // a fine dark line just inside the rim, where the light bends away
    seen *= 1.0 - 0.38 * exp(-pow((depth - 0.004) / 0.003, 2.0));
    col = mix(col, seen, inIce);
  }

  // the bottom stem and fern inside their ice
  col = paintGreen(col, abs(p.y - baseY(p.x)), 0.017, px);
  col = paintGreen(col, fernSd(p), 0.0035, px);

  // the flower inside its ice
  col = paintPetals(col, p, px);
  col = paintDisc(col, p, px);
  col = paintGreen(col, stemSd(p), 0.011, px);

  // the surface of the ice over everything it holds
  if (inIce > 0.0) {
    vec2 L = normalize(vec2(-0.6, 0.8));
    float lit = pow(max(dot(n, L), 0.0), 3.0);
    float side = pow(abs(n.x), 3.0);
    float rim = 1.0 - smoothstep(0.0, 0.0035, depth);
    float streak = smoothstep(0.004, 0.009, depth) * (1.0 - smoothstep(0.012, 0.022, depth));
    float hi = rim * (0.28 + 0.4 * lit) + streak * side * 0.32 + streak * lit * 0.22;
    // a bright pool at the bottom of every drip
    hi += smoothstep(0.6, 0.95, -n.y) * (1.0 - smoothstep(0.0, 0.018, depth)) * 0.25;

    // bubbles: two sizes, scattered through the body of the ice
    float bub = 0.0;
    for (int k = 0; k < 2; k++) {
      float cell = k == 0 ? 0.018 : 0.011;
      vec2 g = p / cell;
      vec2 id = floor(g);
      float h1 = hash12(id + float(k) * 17.0);
      vec2 c = (id + 0.25 + 0.5 * vec2(h1, hash12(id + 5.3 + float(k)))) * cell;
      float r = cell * (0.1 + 0.18 * hash12(id + 9.1));
      float on = step(k == 0 ? 0.72 : 0.8, h1);
      float d = length(p - c);
      bub = max(bub, on * exp(-pow((d - r) / (r * 0.3 + px * 0.6), 2.0)));
    }
    bub *= smoothstep(0.003, 0.008, depth);
    col = mix(col, vec3(0.97, 0.98, 1.0), clamp(hi + bub * 0.55, 0.0, 1.0) * inIce);
  }

  gl_FragColor = vec4(col, 1.0);
}
`;
