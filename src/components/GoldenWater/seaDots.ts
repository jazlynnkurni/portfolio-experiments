// Second pass for the sea panel: soft dots, glitter bokeh and six-ray stars, like molecules seen
// through a defocused lens. The scene pass is drawn small into a texture; here
// it is read back as
//   1. a hazy, blurred ground,
//   2. a field of small soft dots, each one the colour under its centre,
//      gently jostling,
//   3. large translucent bokeh discs wherever the light is brightest,
//   4. fine stipple grain over everything.

export const SEA_DOTS_FRAG = /* glsl */ `
precision highp float;

uniform sampler2D uScene;
uniform vec2  uRes;    // canvas size in device pixels
uniform float uTime;
uniform float uDpr;    // device pixels per CSS pixel, keeps dot sizes physical
uniform vec3  uPaper;  // page colour the edges feather into

#define TAU 6.28318530718

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 scene(vec2 px) {
  return texture2D(uScene, clamp(px / uRes, 0.0, 1.0)).rgb;
}

// the scene pass writes how much raw sun gets through a gap into alpha
float glint(vec2 px) {
  return texture2D(uScene, clamp(px / uRes, 0.0, 1.0)).a;
}

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

vec3 screen(vec3 a, vec3 b) {
  // clamped, so a strong Light setting can never flip a channel (that was the cyan)
  return 1.0 - (1.0 - clamp(a, 0.0, 1.0)) * (1.0 - clamp(b, 0.0, 1.0));
}

// a soft blur from a small disc of taps
vec3 blurred(vec2 px, float r) {
  vec3 s = scene(px) * 0.2;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * TAU / 8.0 + 0.4;
    s += scene(px + vec2(cos(a), sin(a)) * r) * 0.1;
  }
  return s;
}

// One field of dots. Each cell holds one dot that drifts a little around its
// home, takes the colour of the scene under its centre and glows by brightness.
void dotField(vec2 px, float cell, float seed, float t, float sizeK, float alphaK,
              inout vec3 col) {
  vec2 g = px / cell;
  vec2 id = floor(g);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cid = id + vec2(float(i), float(j));
      float h1 = hash12(cid + seed);
      float h2 = hash12(cid + seed + 19.7);
      float h3 = hash12(cid + seed + 47.3);
      // brownian-ish jostle, many slow incommensurate sines
      vec2 jig = 0.16 * vec2(sin(t * (0.6 + 0.9 * h1) + h2 * TAU) + 0.5 * sin(t * (1.3 + h3) + h1 * 9.0),
                             cos(t * (0.5 + 0.8 * h2) + h3 * TAU) + 0.5 * cos(t * (1.1 + h1) + h2 * 7.0));
      vec2 c = (cid + 0.5 + (vec2(h1, h2) - 0.5) * 0.75 + jig) * cell;
      vec3 sc = scene(c);
      float l = luma(sc);
      float r = cell * sizeK * (0.26 + 0.16 * h3 + 0.22 * l);
      float d = length(px - c);
      float disc = smoothstep(r, r * 0.55, d);
      // a faint brighter rim, the way defocused points read through a lens
      float rim = exp(-pow((d - r * 0.82) / (r * 0.14), 2.0)) * 0.06;
      vec3 dc = sc * (1.08 + 0.18 * l) + rim;
      col = mix(col, dc, disc * alphaK * (0.5 + 0.5 * h2));
    }
  }
}

void main() {
  vec2 px = gl_FragCoord.xy;
  float t = uTime;
  float k = uDpr * 0.84; // softer, larger dots for the sea: it should read defocused

  // 1. hazy ground: blurred, lifted, slightly desaturated
  vec3 base = mix(blurred(px, 4.0 * k), blurred(px, 9.0 * k), 0.5); // a moderate lens blur: natural, but the swell still reads
  base = mix(base, vec3(luma(base)), 0.12);
  vec3 col = mix(base, vec3(0.80, 0.78, 0.86), 0.12) * 0.94;

  // 2. molecules: two interleaved fields so the grid never shows
  dotField(px, 13.0 * k, 0.0, t, 1.0, 0.40, col);   // fainter molecules: the blur carries the sea
  dotField(px + 6.5 * k, 8.0 * k, 31.0, t * 1.2, 0.9, 0.24, col);

  // 3. bokeh discs where the sun is brightest
  vec2 g = px / (20.0 * k);
  vec2 id = floor(g);
  vec3 bok = vec3(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cid = id + vec2(float(i), float(j));
      float h1 = hash12(cid + 3.1);
      float h2 = hash12(cid + 8.7);
      float h3 = hash12(cid + 13.9);
      vec2 drift = 0.12 * vec2(sin(t * (0.11 + 0.1 * h1) + h2 * TAU), cos(t * (0.09 + 0.1 * h2) + h1 * TAU));
      vec2 c = (cid + 0.5 + (vec2(h1, h2) - 0.5) * 0.8 + drift) * 20.0 * k;
      // only real sun glints bloom into discs, not the pale sky
      float on = smoothstep(0.12, 0.55, glint(c)) * (0.75 + 0.25 * sin(t * (0.3 + 0.4 * h3) + h1 * TAU));
      float r = 20.0 * k * (0.24 + 0.16 * h3);
      float d = length(px - c);
      float disc = smoothstep(r, r * 0.86, d);
      float rim = exp(-pow((d - r * 0.9) / (r * 0.08), 2.0));
      vec3 tint = mix(vec3(1.0, 0.93, 0.78), vec3(1.0, 0.82, 0.74), h2);
      tint = mix(tint, vec3(0.90, 0.84, 1.0), smoothstep(0.75, 1.0, h3) * 0.6);
      bok = max(bok, tint * (disc * 0.42 + rim * 0.22) * max(on, 0.0));
    }
  }
  col = screen(col, bok);

  // a soft bloom around the glints
  float gb = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * TAU / 8.0;
    gb += glint(px + vec2(cos(a), sin(a)) * 16.0 * k) * 0.125;
  }
  col = screen(col, vec3(1.0, 0.95, 0.82) * gb * 0.55);

  // diffraction stars: every bright glint throws six thin rays, like the lens
  // in the clip. Three lines through each point, fading with distance.
  float star = 0.0;
  for (int a = 0; a < 3; a++) {
    float ang = float(a) * 1.0472 + 0.35;
    vec2 dir = vec2(cos(ang), sin(ang));
    for (int i = 1; i <= 9; i++) {
      float fi = float(i);
      vec2 off = dir * fi * 4.5 * k;
      float w = exp(-fi * 0.32);
      star += (smoothstep(0.35, 0.9, glint(px + off)) + smoothstep(0.35, 0.9, glint(px - off))) * w;
    }
  }
  col = screen(col, vec3(1.0, 0.97, 0.88) * star * 0.22);
  col = screen(col, vec3(1.0, 0.98, 0.92) * smoothstep(0.3, 0.9, glint(px)) * 0.55);

  // 4. stipple grain, fixed in place so it never crawls
  vec2 gp = floor(px / max(k * 0.8, 1.0));
  float n1 = hash12(gp) - 0.5;
  float n2 = hash12(gp + 71.3) - 0.5;
  col *= 1.0 + n1 * 0.16;
  col += vec3(n2, -n2 * 0.4, n2 * 0.6) * 0.03;
  // a lighter speck here and there, like paper tooth
  col = screen(col, vec3(step(0.985, hash12(gp + 5.1)) * 0.10));

  // feather off into the paper: a wide, soft rectangular fade, with only a
  // whisper of grain so the falloff never bands
  vec2 edge = min(px, uRes - px);
  float fw = min(uRes.x, uRes.y) * 0.17;
  float dither = (hash12(gp + 13.7) - 0.5) * fw * 0.08;
  float ex = smoothstep(0.0, fw, edge.x + dither);
  float ey = smoothstep(0.0, fw, edge.y + dither);
  float keep = ex * ey;
  keep = keep * keep * (3.0 - 2.0 * keep);
  // lighten toward the paper first so the darker corners never draw a line
  col = mix(mix(uPaper, col, 0.55), col, smoothstep(0.35, 1.0, keep));
  col = mix(uPaper, col, keep);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
