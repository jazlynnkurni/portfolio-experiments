export const MAX_SHAPES = 12;
export const MAX_BLOOMS = 32;

export const VERT = /* glsl */ `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

/*
  One pass over the garden. Every [data-glass] element is a rounded rect;
  the flagged ones grow icicles off their bottom edge, smooth-unioned into
  the rect so the joint looks melted rather than glued. Inside a shape the
  garden is refracted through a convex bezel, and frost (the material, the
  rime on the top edges, and blooms grown from touches) blurs and whitens
  it into ice crystals.
*/
export const FRAG = /* glsl */ `#version 300 es
precision highp float;

#define MAX_SHAPES ${MAX_SHAPES}
#define MAX_BLOOMS ${MAX_BLOOMS}

uniform sampler2D uBg;
uniform vec2 uRes;
uniform float uDpr;
uniform vec2 uSize;
uniform int uCount;
uniform vec4 uRect[MAX_SHAPES];
uniform vec4 uMeta[MAX_SHAPES];
uniform float uCold;
uniform float uRime;
uniform float uBase;
uniform int uBloomCount;
uniform vec4 uBloom[MAX_BLOOMS];
uniform float uTime;

out vec4 outColor;

float hash11(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
  return s / 0.9375;
}
float ridged(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    float n = 1.0 - abs(noise(p) * 2.0 - 1.0);
    s += a * n * n;
    p = p * 2.1 + vec2(3.7, 1.3);
    a *= 0.5;
  }
  return s / 0.875;
}

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float sdUnevenCapsule(vec2 p, float r1, float r2, float h) {
  p.x = abs(p.x);
  float b = (r1 - r2) / h;
  float a = sqrt(1.0 - b * b);
  float k = dot(p, vec2(-b, a));
  if (k < 0.0) return length(p) - r1;
  if (k > a * h) return length(p - vec2(0.0, h)) - r2;
  return dot(p, vec2(a, b)) - r1;
}

float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

float shapeSdf(int i, vec2 p) {
  vec4 R = uRect[i];
  vec4 M = uMeta[i];
  vec2 c = R.xy + R.zw * 0.5;
  float d = sdRoundBox(p - c, R.zw * 0.5, M.x);
  if (M.y > 0.5 && uCold > 0.02) {
    float yb = R.y + R.w;
    float dy = p.y - yb;
    if (dy > -10.0 && dy < 64.0 && p.x > R.x && p.x < R.x + R.z) {
      float x0 = R.x + M.x * 0.7;
      float x1 = R.x + R.z - M.x * 0.7;
      float sp = 15.0;
      float fi = floor((p.x - x0) / sp);
      float halfW = R.z * 0.5 - M.x;
      for (int j = -1; j <= 1; j++) {
        float k = fi + float(j);
        float cx = x0 + (k + 0.2 + 0.6 * hash11(k * 1.7 + M.z)) * sp;
        if (cx < x0 || cx > x1) continue;
        float h1 = hash11(k * 3.1 + M.z * 1.3);
        float h2 = hash11(k * 5.7 + M.z * 2.1);
        float L = uCold * mix(3.0, 26.0, h1 * h1);
        if (h2 > 0.82) L *= 1.7;
        if (L < 1.5) continue;
        float w0 = mix(2.0, 4.2, h2);
        float ex = max(abs(cx - c.x) - halfW, 0.0);
        float ey = yb - M.x + sqrt(max(M.x * M.x - ex * ex, 0.0));
        vec2 q = p - vec2(cx, ey - 2.0);
        float di = sdUnevenCapsule(q, w0, 0.9, L);
        di = min(di, length(q - vec2(0.0, L - 0.4)) - 1.6);
        d = smin(d, di, 5.0);
      }
    }
  }
  return d;
}

// The ground is rendered into a framebuffer, so its rows run bottom up.
vec3 bgAt(vec2 p) {
  vec2 uv = p / uSize;
  return texture(uBg, vec2(uv.x, 1.0 - uv.y)).rgb;
}

vec3 glassColor(int i, vec2 p) {
  vec4 R = uRect[i];
  vec4 M = uMeta[i];
  float d = shapeSdf(i, p);
  float e = 0.8;
  vec2 g = vec2(
    shapeSdf(i, p + vec2(e, 0.0)) - shapeSdf(i, p - vec2(e, 0.0)),
    shapeSdf(i, p + vec2(0.0, e)) - shapeSdf(i, p - vec2(0.0, e))
  );
  vec2 n = dot(g, g) > 1e-6 ? normalize(g) : vec2(0.0, -1.0);
  float depth = max(-d, 0.0);

  // Convex bezel: the garden is pulled inward hard at the rim, gently in the middle.
  float bez = clamp(min(R.z, R.w) * 0.45, 6.0, 22.0);
  float t = clamp(depth / bez, 0.0, 1.0);
  float edge = pow(1.0 - t, 2.4);
  float disp = edge * bez * 1.1;
  vec2 c = R.xy + R.zw * 0.5;
  vec2 sp = c + (p - c) * 0.965 - n * disp;

  // Frost: the material, rime settled on the top edges, and touch blooms.
  float baseF = uBase <= 1.0 ? uBase * 0.4 : 0.4 + (uBase - 1.0) * 0.32;
  float rimW = 2.5 + 9.0 * uCold;
  float rim = uRime * (1.0 - smoothstep(0.0, rimW, depth)) * (0.3 + 0.7 * max(-n.y, 0.0));
  rim *= 0.45 + 0.55 * smoothstep(0.3, 0.7, fbm(p * 0.11 + M.z));

  float jagShared = fbm(p * 0.085 + 7.0) - 0.5;
  float B = 0.0;
  for (int k = 0; k < MAX_BLOOMS; k++) {
    if (k >= uBloomCount) break;
    vec4 b = uBloom[k];
    float age = uTime - b.z;
    if (age < 0.0) continue;
    float Rm = 56.0 + 44.0 * uCold;
    vec2 q = p - b.xy;
    float dist = length(q);
    if (dist > Rm * 1.5) continue;
    float fade = b.w < 0.0 ? 1.0 : 1.0 - smoothstep(0.9, 3.6, uTime - b.w);
    if (fade <= 0.0) continue;
    float r = Rm * (1.0 - exp(-age * 2.4)) * mix(0.35, 1.0, fade);
    vec2 dir = dist > 0.001 ? q / dist : vec2(1.0, 0.0);
    float spikes = noise(dir * 2.6 + float(k) * 7.3);
    float jag = (spikes - 0.5) * Rm * 0.55 + jagShared * 22.0;
    float s = 1.0 - smoothstep(r * 0.55, r, dist + jag);
    B = max(B, s * fade);
  }
  float F = clamp(baseF + rim * 0.85 + B * 0.95, 0.0, 1.0);

  float ca = disp * 0.07;
  vec3 sharp = vec3(bgAt(sp - n * ca).r, bgAt(sp).g, bgAt(sp + n * ca).b);
  vec3 col = sharp;
  if (F > 0.005) {
    float br = F * 10.0;
    vec3 acc = vec3(0.0);
    for (int k = 0; k < 12; k++) {
      float fk = float(k);
      float a = fk * 2.39996;
      float rr = sqrt((fk + 0.5) / 12.0) * br;
      acc += bgAt(sp + vec2(cos(a), sin(a)) * rr);
    }
    col = mix(sharp, acc / 12.0, smoothstep(0.0, 0.15, F));
  }

  // Frost whitens a dark ground; on the white page it shows as cool crystal.
  float lum = dot(bgAt(p), vec3(0.299, 0.587, 0.114));
  float light = smoothstep(0.55, 0.95, lum);
  vec3 frostCol = mix(vec3(0.93, 0.965, 0.99), vec3(0.8, 0.86, 0.92), light);
  float fern = ridged(p * vec2(0.05, 0.07) + M.z * 3.0);
  float snowy = smoothstep(1.0, 2.0, uBase);
  float whiteAmt = F * (0.34 + 0.22 * snowy) + F * fern * (0.3 + 0.1 * snowy);
  col = mix(col, frostCol, clamp(whiteAmt, 0.0, 0.92));

  float hs = hash21(floor(p / 2.0) + M.z * 11.0);
  float glint = step(0.994 - F * 0.022, hs) * F;
  col = mix(col + glint * 0.7, mix(col, vec3(0.62, 0.7, 0.8), glint * 0.7), light);

  // Glass catches light: a faint lift, a top-down sheen, and a lit rim.
  col = col * 1.02 + 0.03;
  float vy = clamp((p.y - R.y) / max(R.w, 1.0), 0.0, 1.0);
  col += (1.0 - vy) * 0.035;
  vec2 L1 = normalize(vec2(-0.55, -0.85));
  float lit = pow(max(dot(n, L1), 0.0), 1.4);
  float lit2 = pow(max(dot(n, -L1), 0.0), 2.0);
  float band = 1.0 - smoothstep(0.0, 1.8, depth);
  col += band * (0.55 * lit + 0.2 * lit2);
  col += (1.0 - smoothstep(0.0, 7.0, depth)) * 0.07 * lit;
  // On white the bright rim vanishes, so the edge reads as a fine cool line,
  // darker where it turns away from the light, with a faint cool body.
  col = mix(col, col * vec3(0.975, 0.985, 0.995), light);
  col = mix(col, vec3(0.7, 0.75, 0.8), band * light * (0.35 + 0.35 * lit2 + 0.1 * lit));

  // Tinted pieces (thumbs, the switch when on) whiten on a dark ground and
  // grey on the white page, so they show on both.
  col = mix(col, mix(vec3(1.0), vec3(0.2, 0.23, 0.26), light), M.w);
  return col;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  int top = -1;
  int under = -1;
  float dTop = 1e5;
  float dSh = 1e5;
  for (int i = 0; i < MAX_SHAPES; i++) {
    if (i >= uCount) break;
    vec4 R = uRect[i];
    if (p.x < R.x - 48.0 || p.x > R.x + R.z + 48.0 || p.y < R.y - 48.0 || p.y > R.y + R.w + 72.0) continue;
    float d = shapeSdf(i, p);
    if (d < 0.75) {
      if (top >= 0 && dTop < 0.0) under = top;
      top = i;
      dTop = d;
    }
    vec2 c = R.xy + R.zw * 0.5;
    dSh = min(dSh, sdRoundBox(p - c - vec2(0.0, 7.0), R.zw * 0.5, uMeta[i].x));
  }

  vec3 bg = bgAt(p);
  float sh = (1.0 - smoothstep(-6.0, 22.0, dSh)) * 0.24;
  vec3 ground = bg * (1.0 - sh);
  if (top < 0) {
    outColor = vec4(ground, 1.0);
    return;
  }
  vec3 gcol = glassColor(top, p);
  float cov = clamp(0.5 - dTop * uDpr, 0.0, 1.0);
  if (cov < 1.0) {
    vec3 u = under >= 0 ? glassColor(under, p) : ground;
    gcol = mix(u, gcol, cov);
  }
  outColor = vec4(gcol, 1.0);
}
`;
