// Sun through leaves: looking up into the sun through a backlit maple canopy.
// The leaves sway, the gaps between them open and close, and wherever a gap
// lines up with the sun a hard glint sparks and throws a small star. Pale
// overexposed sky shows through the thinner parts, a dark clump of leaves
// fills the bottom right. Same pipeline as Quiet afternoon: this pass paints
// the scene small, dots.ts rebuilds it out of soft dots.
//
// The painting lives in a 4 : 5 frame (x 0..0.8, y 0..1, y up). Alpha carries
// the raw sun getting through each gap, which dots.ts turns into bokeh and
// diffraction stars, so the pale sky itself never sparkles.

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
uniform float uDetail;
uniform float uLight;   // sun strength, 1 default
uniform float uWind;    // how hard the leaves move, 1 default
uniform float uWindT;   // wind clock, integrated on the CPU so a slider change never jumps

#define AR 0.8
#define CX 0.4
#define TAU 6.28318530718

// ---------------------------------------------------------------- noise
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

vec3 screen(vec3 a, vec3 b) {
  return 1.0 - (1.0 - clamp(a, 0.0, 1.0)) * (1.0 - clamp(b, 0.0, 1.0));
}

float gust(float t) {
  return sin(t * 0.23) * 0.5 + sin(t * 0.371 + 1.3) * 0.3 + sin(t * 0.713 + 2.1) * 0.2;
}

// ---------------------------------------------------------------- the scene's layout
// The sun sits behind the canopy a little left of centre; its glints run in a
// loose column above and below it, the way they do in the clip.
const vec2 SUN = vec2(0.375, 0.50);

// how full the canopy is here (1 dense, 0 open): open around the sun column,
// on a patch of sky on the right and a sliver on the left edge
float canopy(vec2 p, float layer) {
  float d = 1.0;
  // around the sun the canopy is still full, just pricked with small gaps
  vec2 s = (p - SUN) / vec2(0.05, 0.26);
  d -= 0.08 * exp(-dot(s, s));
  vec2 r = (p - vec2(0.77, 0.50)) / vec2(0.10, 0.12);
  d -= 1.15 * exp(-dot(r, r));
  vec2 l = (p - vec2(0.0, 0.52)) / vec2(0.045, 0.09);
  d -= 1.05 * exp(-dot(l, l));
  d += (fbm3(p * 5.0 + layer * 3.1) - 0.5) * 0.22;
  return clamp(d, 0.0, 1.0);
}

float sdCapsule(vec2 p, vec2 a, vec2 b, float r) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

// A real leaf, two kinds mixed through the canopy. Most are broad with a
// pointed tip (linden, beech); the rest are maple, three big pointed lobes
// and two small ones with deep sinuses between. Each is tilted at its own
// angle, so it shows squashed rather than flat-on. Tip points up (+y), stem
// hangs down. vein returns the midrib and main veins for shading.
float leafD(vec2 q, float R, float h, out float vein) {
  q.x /= mix(0.45, 1.0, fract(h * 7.31));     // foreshortened: tilted away from us
  float d;
  if (h < 0.42) {
    // ovate: a pointed vesica on top, a rounder ellipse below
    float c = 0.46 * R, rc = 1.01 * R;
    float ves = max(length(q - vec2(c, 0.0)), length(q + vec2(c, 0.0))) - rc;
    float ell = (length(q / vec2(0.58, 0.82)) - R) * 0.6;
    d = mix(ell, ves, smoothstep(-0.2 * R, 0.3 * R, q.y));
    d += 0.012 * R * sin(atan(q.x, q.y) * 34.0);                  // fine teeth
    vein = smoothstep(0.035 * R, 0.0, abs(q.x)) * step(-0.75 * R, q.y) * step(q.y, 0.8 * R);
    vein = max(vein, smoothstep(0.03 * R, 0.0, abs(fract((q.y - abs(q.x) * 0.9) / (0.32 * R)) - 0.5) * 0.32 * R) * step(abs(q.x), 0.5 * R) * 0.5);
  } else {
    // maple: lobes at the top, upper sides and lower sides, pointed tips
    float a = atan(q.x, q.y);
    float r = pow(max(cos(a * 1.7), 0.0), 3.0);
    r = max(r, 0.85 * pow(max(cos((a - 1.0) * 1.7), 0.0), 3.0));
    r = max(r, 0.85 * pow(max(cos((a + 1.0) * 1.7), 0.0), 3.0));
    r = max(r, 0.42 * pow(max(cos((a - 2.0) * 1.9), 0.0), 3.0));
    r = max(r, 0.42 * pow(max(cos((a + 2.0) * 1.9), 0.0), 3.0));
    r = R * (0.36 + 0.64 * r);
    r *= 1.0 + 0.05 * sin(a * 22.0);                                 // jagged edge
    d = length(q) - r;
    float va = min(min(abs(a), abs(abs(a) - 1.0)), abs(abs(a) - 2.0));
    vein = smoothstep(0.05, 0.0, va * length(q) / R) * step(length(q), r * 0.9);
  }
  d = min(d, sdCapsule(q, vec2(0.0, -0.2 * R), vec2(0.06 * R, -1.15 * R), 0.035 * R)); // stem
  return d;
}

// One depth of leaves. Each leaf hangs from its own twig and swings on it;
// the whole layer sways with the gusts, nearer layers more.
void leafLayer(vec2 p, float scale, float layer, float wt, float wind, float g, float rust,
               float sunK, inout vec3 col, inout float cover, inout float rimAll) {
  vec2 sway = vec2(sin(wt * 0.9 + layer * 1.7), 0.5 * cos(wt * 0.7 + layer)) * 0.004 * wind * (1.0 + layer * 0.5)
            + vec2(g, g * 0.3) * 0.007 * wind * (0.6 + 0.35 * layer);
  vec2 gq = (p + sway) * scale;
  vec2 id = floor(gq);
  float aa = 0.0016;
  float depth = layer / 3.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cid = id + vec2(float(i), float(j));
      float h1 = hash12(cid + layer * 17.0);
      float h2 = hash12(cid + layer * 17.0 + 5.3);
      float h3 = hash12(cid + layer * 17.0 + 9.1);
      float h4 = hash12(cid + layer * 17.0 + 13.7);
      // jitter and size are kept so a leaf, stem and all, never reaches past the
      // neighbouring cells this loop searches; otherwise it would clip as it swings
      vec2 c = cid + 0.5 + (vec2(h1, h2) - 0.5) * 0.5;
      vec2 wc = c / scale - sway;                 // where the leaf is in the painting
      // whether a leaf grows here is decided where it hangs at rest, so the
      // wind can move it but never makes it blink in or out
      if (h3 > canopy(c / scale, layer)) continue;
      // each leaf swings on its twig, faster little shivers when it gusts
      float ang = h4 * TAU
                + wind * 0.30 * sin(wt * (1.0 + h1 * 1.4) + h2 * TAU)
                + g * 0.25 * wind
                + rust * 0.12 * sin(wt * (4.0 + 3.0 * h3) + h1 * 9.0);
      float R = 0.52 + 0.20 * h1; // reach (R x 1.19 incl. stem) + jitter stays under the 1.25 cells searched
      vec2 q = rot(ang) * (gq - c);
      float vein;
      float d = leafD(q, R, hash12(cid + layer * 17.0 + 21.9), vein) / scale;
      float m = smoothstep(aa, -aa, d);
      if (m <= 0.0) continue;
      // backlit: leaves near the sun glow yellow-green, far ones and near
      // ones in silhouette go dark
      vec2 sv = (wc - SUN) / vec2(0.18, 0.30);
      float near = exp(-dot(sv, sv));
      float trans = (0.25 + 0.75 * near) * (0.5 + 0.5 * h2) * (1.0 - 0.5 * depth);
      vec3 dark = mix(vec3(0.09, 0.20, 0.08), vec3(0.03, 0.08, 0.05), depth * depth);
      dark *= 0.8 + 0.4 * h2;
      vec3 lit = mix(vec3(0.34, 0.56, 0.16), vec3(0.78, 0.88, 0.38), near);
      vec3 lc = mix(dark, lit, clamp(trans * sunK, 0.0, 1.0));
      lc *= 0.85 + 0.3 * smoothstep(R, 0.0, length(q)) * trans;   // brighter at the heart
      lc = mix(lc, lc * 1.3 + 0.04, vein * (0.25 + trans) * 0.5);
      lc *= 0.9 + 0.2 * vnoise(q * 30.0 + h1 * 40.0);
      // sun leaking round the edge of the leaf
      float rim = smoothstep(-0.0035, -0.0004, d) * near * (1.0 - 0.5 * depth);
      lc = screen(lc, vec3(1.0, 0.96, 0.80) * rim * 0.8 * sunK);
      rimAll = max(rimAll, rim * m);
      col = mix(col, lc, m);
      cover = max(cover, m);
    }
  }
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float sa = uRes.x / uRes.y;
  vec2 p;
  if (sa > AR) {
    p = vec2(uv.x * AR, 0.5 + (uv.y - 0.5) * AR / sa);
  } else {
    p = vec2(CX + (uv.x - 0.5) * sa, uv.y);
  }

  float t = uTime;
  float wt = uWindT;
  float wind = uWind;
  float sunK = clamp(uLight, 0.0, 1.8);
  float g = gust(wt) * wind;
  float rust = wind * wind * (0.55 + 0.45 * smoothstep(-0.3, 0.8, gust(wt * 0.6 + 3.0)));

  // ------------------------------------------------ sky: overexposed, warm near the sun
  vec2 sd = (p - SUN) / vec2(1.0, 1.25);
  float sunDist = length(sd);
  vec3 col = mix(vec3(0.80, 0.86, 0.84), vec3(0.95, 0.94, 0.86), smoothstep(0.7, 0.1, sunDist));
  col = screen(col, vec3(1.0, 0.98, 0.90) * exp(-sunDist * 9.0) * 0.6 * sunK);
  col *= 0.75 + 0.25 * min(sunK, 1.2);
  vec3 sky = col;

  // ------------------------------------------------ leaves, far to near, and the branches
  float cover = 0.0, rimAll = 0.0;
  leafLayer(p, 25.0, 0.0, wt, wind, g, rust, sunK, col, cover, rimAll);
  leafLayer(p, 17.5, 1.0, wt, wind, g, rust, sunK, col, cover, rimAll);
  // dark branches threading through the middle of the canopy
  vec2 pb = p + vec2(g, 0.0) * 0.004 * wind;
  float br = 1.0;
  br = min(br, abs(pb.y - (0.86 - 0.35 * pb.x + 0.04 * sin(pb.x * 9.0))) - 0.0035 * (1.2 - pb.x));
  br = min(br, abs(pb.y - (0.40 + 0.55 * pb.x - 0.05 * sin(pb.x * 7.0 + 1.0))) - 0.0025);
  br = min(br, abs(pb.x - (0.09 + 0.10 * pb.y + 0.02 * sin(pb.y * 11.0))) - 0.003 * step(0.3, pb.y));
  float brM = smoothstep(0.0015, -0.0015, br + (vnoise(pb * 200.0) - 0.5) * 0.002);
  col = mix(col, vec3(0.03, 0.05, 0.04), brM);
  cover = max(cover, brM);
  leafLayer(p, 11.5, 2.0, wt, wind, g, rust, sunK, col, cover, rimAll);
  leafLayer(p, 7.5, 3.0, wt, wind, g, rust, sunK, col, cover, rimAll);

  // ------------------------------------------------ the dark clump, bottom right
  float x = p.x;
  float edgeY = 0.10 + 0.32 * smoothstep(0.28, 0.62, x) + 0.04 * smoothstep(0.0, 0.25, 0.25 - x);
  edgeY += (fbm3(vec2(x * 14.0 + g * 0.3 * wind, 2.0)) - 0.5) * 0.06;
  edgeY += 0.018 * pow(abs(sin(x * 46.0 + 0.6 * sin(wt * 0.8) * wind)), 0.5);   // leafy bumps on its edge
  edgeY += 0.05 * smoothstep(0.5, 0.0, abs(x - 0.40) / 0.08) * step(0.3, x);         // a rounder lump where it meets the sun column
  float clump = smoothstep(0.004, -0.004, p.y - edgeY);
  vec3 clumpC = mix(vec3(0.01, 0.03, 0.035), vec3(0.04, 0.08, 0.07), fbm3(p * 12.0));
  col = mix(col, clumpC, clump);
  cover = max(cover, clump);

  // ------------------------------------------------ glints: raw sun through the gaps
  float open = 1.0 - cover;
  vec2 gv = (p - SUN) / vec2(0.07, 0.30);
  float column = exp(-dot(gv, gv));
  // tiny gaps anywhere in the upper canopy prick through a little too
  float upper = smoothstep(0.35, 0.75, p.y);
  float glint = open * (column + 0.22 * upper) * sunK;
  // the brightest come from gaps right against the sun; a flicker as tiny
  // leaves cross them
  glint *= 0.75 + 0.25 * vnoise(p * 140.0 + vec2(wt * 3.0, -wt * 2.0));
  glint += rimAll * column * 0.35 * sunK;
  glint *= 1.4;   // raw sun is far brighter than the sky around it
  col = screen(col, vec3(1.0, 0.98, 0.92) * clamp(glint * 1.4, 0.0, 1.0));

  // a faint teal ghost from the lens, like in the clip
  float ghostD = length((p - (SUN + vec2(0.035, -0.10))) / vec2(1.0, 1.1));
  float ghost = smoothstep(0.055, 0.045, ghostD) * smoothstep(0.02, 0.05, ghostD);
  col = screen(col, vec3(0.20, 0.55, 0.50) * ghost * 0.22 * sunK);

  // ------------------------------------------------ grade and vignette
  col = mix(col, col * vec3(0.92, 1.0, 0.96), 0.4);    // the clip's cool shadows
  float vig = smoothstep(1.25, 0.35, length((uv - 0.5) * vec2(1.0, 1.1)));
  col *= mix(vec3(0.70, 0.74, 0.76), vec3(1.0), vig);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), clamp(glint, 0.0, 1.0));
}
`;
