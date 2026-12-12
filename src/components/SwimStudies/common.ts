// GLSL shared by both swim paintings: noise, shapes and a watercolour wash.

export const VERT = /* glsl */ `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

export const COMMON = /* glsl */ `
precision highp float;

uniform vec2  uRes;
uniform float uTime;
uniform float uDetail;
uniform float uLight;   // sun strength, 1 default
uniform float uWater;   // how much the water moves, 1 default
uniform float uWaterT;  // water clock, integrated on the CPU so the slider never jumps

#define AR 0.75
#define CX 0.375
#define TAU 6.28318530718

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

mat2 rot(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

// a limb: a capsule whose radius tapers from ra at a to rb at b
float sdLimb(vec2 p, vec2 a, vec2 b, float ra, float rb) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}

float sdEllipse(vec2 p, vec2 c, vec2 r, float ang) {
  vec2 q = rot(ang) * (p - c);
  return (length(q / r) - 1.0) * min(r.x, r.y);
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

vec3 screen(vec3 a, vec3 b) {
  return 1.0 - (1.0 - clamp(a, 0.0, 1.0)) * (1.0 - clamp(b, 0.0, 1.0));
}

// Underwater caustics: bright, thin, wandering ribbons, the light the
// surface focuses. Ridges of two drifting, warped noise fields.
float caustic(vec2 p, float t) {
  vec2 w = vec2(fbm3(p * 0.9 + vec2(t * 0.11, 0.0)), fbm3(p * 0.9 + vec2(5.2, -t * 0.09)));
  vec2 q = p + 1.2 * w;
  float r1 = 1.0 - abs(2.0 * vnoise(q + vec2(t * 0.16, t * 0.05)) - 1.0);
  float r2 = 1.0 - abs(2.0 * vnoise(q * 1.7 + vec2(-t * 0.12, t * 0.13) + 9.0) - 1.0);
  return pow(r1 * 0.6 + r2 * 0.4, 7.0);
}

// Distance to the nearest edge of a drifting cell network (F2 - F1). Small
// values are the edges. Used for caustic lines: light focused by the waves
// lands as a branching net of thin bright lines around darker cells.
float cellEdge(vec2 p, float t) {
  vec2 ip = floor(p);
  vec2 f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(float(i), float(j));
      vec2 h = vec2(hash12(ip + o), hash12(ip + o + 7.3));
      vec2 pt = o + 0.5 + 0.38 * sin(t * 0.55 + TAU * h);
      float d = length(pt - f);
      if (d < d1) { d2 = d1; d1 = d; }
      else if (d < d2) { d2 = d; }
    }
  }
  return d2 - d1;
}

// the caustic net, warped so the cells wobble like real light, with a finer
// branching octave laid over it
float causticNet(vec2 p, float t) {
  vec2 w = vec2(fbm3(p * 0.25 + vec2(t * 0.06, 0.0)), fbm3(p * 0.25 + vec2(4.1, -t * 0.05))) - 0.5;
  vec2 q = p + w * 1.6;
  float e1 = cellEdge(q, t);
  float e2 = cellEdge(q * 2.1 + 3.7, t * 1.3);
  return min(e1, e2 * 1.6);
}

// watercolour: a flat wash that pools a little darker at its edges
vec3 wash(vec3 c, float d, float aa) {
  return c * (1.0 - 0.16 * smoothstep(-0.012, 0.0, d) * step(d, aa));
}

// map the fragment into the painting frame, cover-fit
vec2 framePoint(out vec2 uv) {
  uv = gl_FragCoord.xy / uRes;
  float sa = uRes.x / uRes.y;
  if (sa > AR) return vec2(uv.x * AR, 0.5 + (uv.y - 0.5) * AR / sa);
  return vec2(CX + (uv.x - 0.5) * sa, uv.y);
}

// paper and a soft vignette, the same finish as the other pieces
vec3 finish(vec3 col, vec2 p, vec2 uv) {
  vec2 gp = p * uRes.y / max(uDetail, 0.5);
  col *= 1.0 + (hash12(floor(gp * 0.9)) - 0.5) * 0.04;
  col *= 1.0 + (vnoise(rot(0.6) * p * vec2(420.0, 60.0)) - 0.5) * 0.025;
  float vig = smoothstep(1.3, 0.35, length((uv - 0.5) * vec2(1.0, 1.1)));
  return col * mix(vec3(0.84, 0.86, 0.90), vec3(1.0), vig);
}
`;
