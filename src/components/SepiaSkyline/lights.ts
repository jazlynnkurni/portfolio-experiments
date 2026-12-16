// Second pass: the soft sepia scene, rebuilt in molecule dots, with every city
// light drawn as a crafted lens disc the way fara draws hers:
// - a seven-sided aperture, a little rotated per light
// - edges that jitter, so no two discs are perfectly round
// - a brighter rim where the light piles up at the edge of the defocus
// - soft noise inside, warped like a fisheye, then brushed along one angle
//   with a domain warp, so each disc looks painted rather than drawn
// - nearly white at the centre with the colour at the rim, as blown-out
//   lights are; only the brightest lights become discs
// - a rare flicker dip, so the city twinkles without blinking
// then a warm glow, paper grain, and the feather into the page.

export const LIGHTS_FRAG = /* glsl */ `
precision highp float;

uniform sampler2D uScene;
uniform vec2  uRes;
uniform float uTime;
uniform float uDpr;
uniform vec3  uPaper;
uniform float uLight;

#define TAU 6.28318530718
#define PI 3.14159265359

// fara's disc, as numbers
#define LIGHT_SIZE 9.5      // disc radius in CSS px
#define SIZE_VARIANCE 0.45
#define BLADES 7.0
#define EDGE_JITTER 0.05
#define EDGE_JITTER_FREQ 9.0
#define EDGE_START 0.62     // where the rim begins, as a fraction of the radius
#define EDGE_WIDTH 0.30
#define NOISE_STRENGTH 0.55
#define NOISE_SCALE 1.6
#define NOISE_FISHEYE 1.8
#define BRUSH_ANGLE 0.4
#define BRUSH_STRETCH 2.2
#define DOMAIN_WARP 0.8
#define FALLOFF 0.34        // soft outer edge, as a fraction of the radius: blurred, so the blades only hint
#define FLICKER_DIP 0.55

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

mat2 rot(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

vec4 scene(vec2 px) {
  return texture2D(uScene, clamp(px / uRes, 0.0, 1.0));
}

vec3 screen(vec3 a, vec3 b) {
  return 1.0 - (1.0 - clamp(a, 0.0, 1.0)) * (1.0 - clamp(b, 0.0, 1.0));
}

vec3 blurred(vec2 px, float r) {
  vec3 s = scene(px).rgb * 0.2;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * TAU / 8.0 + 0.4;
    s += scene(px + vec2(cos(a), sin(a)) * r).rgb * 0.1;
  }
  return s;
}

// the discs are the brightest lights: floodlit crowns, waterfront LED street
// lamps (about 3000K) and a little old sodium. Red and blue never become discs.
vec3 palette(float h) {
  if (h < 0.80) return vec3(1.000, 0.843, 0.639);   // LED street light #ffd7a3
  if (h < 0.90) return vec3(0.949, 0.824, 0.604);   // floodlit halo #f2d29a
  return vec3(1.000, 0.604, 0.239);                 // old sodium #ff9a3d
}

// one lens disc: returns its body light at d (offset from its centre, in px),
// and its rim separately, so the colour can sit at the rim
float lensDisc(vec2 d, float R, float seed, float t, out float rimOut) {
  rimOut = 0.0;
  vec2 q = d / R;
  float r = length(q);
  if (r > 1.3) return 0.0;
  // seven-bladed aperture, each light turned a little
  float a = atan(q.y, q.x) + seed * 0.6;
  float sector = TAU / BLADES;
  float poly = cos(PI / BLADES) / cos(mod(a, sector) - PI / BLADES);
  float rn = r / mix(1.0, poly, 0.55);                     // rounder: the seven blades only round off the edge a little
  rn += EDGE_JITTER * (vnoise(vec2(a * EDGE_JITTER_FREQ / TAU * 6.0, seed * 13.0)) - 0.5) * 2.0;
  float inside = smoothstep(1.0, 1.0 - FALLOFF, rn);
  float rim = smoothstep(EDGE_START, EDGE_START + EDGE_WIDTH, rn) * inside * smoothstep(1.05, 0.80, rn);   // the rim softens with the edge
  // fisheye noise inside, brushed along one angle with a domain warp
  vec2 f = q * (1.0 + NOISE_FISHEYE * dot(q, q) * 0.25);
  f = rot(BRUSH_ANGLE) * f;
  f.x /= BRUSH_STRETCH;
  f += DOMAIN_WARP * 0.3 * vec2(vnoise(f * 3.0 + seed * 7.0), vnoise(f * 3.0 + seed * 11.0 + 5.0));
  float n = vnoise(f * NOISE_SCALE * 3.0 + seed * 17.0);
  float body = inside * (1.0 - NOISE_STRENGTH * 0.5 + NOISE_STRENGTH * 0.5 * n);
  // a rare flicker dip, each light on its own slow clock
  float dip = 1.0 - FLICKER_DIP * smoothstep(0.96, 1.0, sin(t * (0.3 + 0.5 * fract(seed * 3.7)) + seed * TAU));
  rimOut = rim * dip;
  return body * dip;
}

void main() {
  vec2 px = gl_FragCoord.xy;
  float t = uTime;
  float k = uDpr;
  float L = clamp(uLight, 0.0, 1.8);

  // the soft scene underneath, lightly blurred, as fara's soft base
  vec3 col = mix(blurred(px, 2.0 * k), blurred(px, 5.0 * k), 0.5);

  // molecules: a fine field of soft dots, the series' texture
  {
    float cell = 8.0 * k;
    vec2 g = px / cell;
    vec2 id = floor(g);
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 cid = id + vec2(float(i), float(j));
        float h1 = hash12(cid), h2 = hash12(cid + 19.7);
        vec2 c = (cid + 0.5 + (vec2(h1, h2) - 0.5) * 0.7 + 0.10 * vec2(sin(t * (0.5 + h1) + h2 * TAU), cos(t * (0.4 + h2) + h1 * TAU))) * cell;
        vec3 sc = scene(c).rgb;
        float r = cell * (0.30 + 0.15 * hash12(cid + 47.3));
        float dm = smoothstep(r, r * 0.5, length(px - c));
        col = mix(col, sc * 1.06, dm * 0.40);
      }
    }
  }

  // the warm glow the lights throw into the haze
  float gl = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * TAU / 8.0;
    gl += scene(px + vec2(cos(a), sin(a)) * 14.0 * k).a * 0.125;
  }
  col = screen(col, vec3(0.95, 0.84, 0.66) * gl * 0.30 * L);   // the warm glow round the brightest lights

  // the lens discs: each light, sampled where the scene says the city is lit
  vec3 discs = vec3(0.0);
  float spacing = 13.0 * k;
  vec2 g = px / spacing;
  vec2 id = floor(g);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cid = id + vec2(float(i), float(j));
      float h1 = hash12(cid + 3.1), h2 = hash12(cid + 8.7), h3 = hash12(cid + 13.9);
      vec2 c = (cid + 0.5 + (vec2(h1, h2) - 0.5) * 0.9) * spacing;
      float here = scene(c).a;
      if (h3 > here * 0.80) continue;                        // only the brightest lights become discs
      // sized by brightness, and biggest at the waterline, nearest the lens
      float nearLens = mix(1.35, 0.70, smoothstep(0.12, 0.60, c.y / uRes.y));
      float R = LIGHT_SIZE * k * (1.0 + SIZE_VARIANCE * (hash12(cid + 21.0) * 2.0 - 1.0)) * (0.6 + 0.6 * here) * nearLens;
      float rimL;
      float body = lensDisc(px - c, R, h1 * 10.0 + h2, t, rimL);
      // blown out: nearly white at the centre, the colour lives at the rim;
      // smaller discs are fainter
      vec3 tint = palette(hash12(cid + 33.0));
      vec3 discC = vec3(1.0, 0.98, 0.95) * body * 0.70 + tint * rimL * 0.55;
      float opacity = (0.45 + 0.55 * here) * smoothstep(3.0 * k, 12.0 * k, R);
      discs = screen(discs, discC * opacity);
    }
  }
  col = screen(col, discs * (0.55 + 0.45 * L));

  // paper: fixed grain, like fara's overlay texture
  vec2 gp = floor(px / max(k * 0.8, 1.0));
  col *= 1.0 + (hash12(gp) - 0.5) * 0.12;
  col += vec3(1.0, 0.6, 0.2) * (hash12(gp + 71.3) - 0.5) * 0.02;

  // feather into the paper
  vec2 edge = min(px, uRes - px);
  float fw = min(uRes.x, uRes.y) * 0.12;
  float dither = (hash12(gp + 13.7) - 0.5) * fw * 0.08;
  float keep = smoothstep(0.0, fw, edge.x + dither) * smoothstep(0.0, fw, edge.y + dither);
  keep = keep * keep * (3.0 - 2.0 * keep);
  col = mix(mix(uPaper, col, 0.55), col, smoothstep(0.35, 1.0, keep));
  col = mix(uPaper, col, keep);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
