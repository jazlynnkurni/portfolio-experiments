// Golden water: late sun on a lake, seen through dark silhouettes. Slender
// trunks with heart-shaped leaves on the left, broad leaves hanging from the
// top, a thick trunk in the middle with a sunlit wooden dock behind it, and a
// wall of dense dark foliage on the right. The water glitters gold and its
// ripples drift; the leaves sway.
// Frame 16 : 9 (x 0..1.778, y 0..1, y up). Alpha carries the sun glints that
// dots.ts turns into bokeh.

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
uniform float uLight;   // how strong the sun on the water is, 1 default
uniform float uWind;    // how much the leaves and ripples move, 1 default
uniform float uWindT;   // wind clock, integrated on the CPU

#define AR 1.7778
#define CX 0.8889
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

float sdBox(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

vec3 screen(vec3 a, vec3 b) {
  return 1.0 - (1.0 - clamp(a, 0.0, 1.0)) * (1.0 - clamp(b, 0.0, 1.0));
}

float gust(float t) {
  return sin(t * 0.23) * 0.5 + sin(t * 0.371 + 1.3) * 0.3 + sin(t * 0.713 + 2.1) * 0.2;
}

// a leaf with a pointed tip: heart-shaped ones are wider at the base
float leafD(vec2 q, float R, float heart) {
  float c = 0.46 * R, rc = 1.01 * R;
  float ves = max(length(q - vec2(c, 0.0)), length(q + vec2(c, 0.0))) - rc;
  vec2 hq = vec2(abs(q.x) - 0.32 * R, q.y + 0.18 * R);              // two lobes at the base
  float lobes = length(hq / vec2(0.62, 0.55)) - 0.62 * R;
  float base = mix((length(q / vec2(0.60, 0.80)) - R) * 0.6, lobes, heart);
  return mix(base, ves, smoothstep(-0.15 * R, 0.25 * R, q.y));
}

// how full the foliage is here (0 water shows, 1 solid leaves)
float foliage(vec2 p) {
  float rx = p.x / AR, ry = 1.0 - p.y;            // the clip's own frame, 0..1 from top-left
  float d = 0.0;
  d = max(d, 0.50 * smoothstep(0.16, 0.10, rx) * smoothstep(0.08, 0.20, ry) * smoothstep(0.92, 0.80, ry));   // heart leaves on the left trunks
  d = max(d, 0.78 * smoothstep(0.20, 0.27, rx) * smoothstep(0.60, 0.52, rx) * smoothstep(0.56, 0.42, ry));    // broad leaves hanging from the top
  d = max(d, 0.55 * smoothstep(0.33, 0.37, rx) * smoothstep(0.45, 0.41, rx) * smoothstep(0.48, 0.56, ry) * smoothstep(0.74, 0.68, ry)); // a small plant left of the dock
  d = max(d, 0.97 * smoothstep(0.56, 0.63, rx) * (1.0 - 0.35 * smoothstep(0.12, 0.0, ry) * smoothstep(0.72, 0.62, rx)));   // the dark wall on the right
  d = max(d, 0.92 * smoothstep(0.86, 0.93, ry) * (1.0 - smoothstep(0.38, 0.42, rx) * smoothstep(0.62, 0.58, rx) * smoothstep(0.93, 0.88, ry))); // a dark strip along the bottom, clear of the dock
  d = max(d, 0.85 * smoothstep(0.20, 0.30, rx) * smoothstep(0.18, 0.06, ry));                             // the canopy across the top
  d += (fbm3(p * 6.0) - 0.5) * 0.12;
  return clamp(d, 0.0, 1.0);
}

void leafLayer(vec2 p, float scale, float layer, float wt, float wind, float g, inout float cover) {
  // the whole layer sways with the wind, nearer layers more, and leans with each gust
  vec2 sway = vec2(sin(wt * 0.8 + layer * 1.9), 0.4 * cos(wt * 0.6 + layer)) * 0.009 * wind * (1.0 + layer * 0.4)
            + vec2(g, g * 0.25) * 0.014 * wind;
  vec2 gq = (p + sway) * scale;
  vec2 id = floor(gq);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cid = id + vec2(float(i), float(j));
      float h1 = hash12(cid + layer * 11.0);
      float h2 = hash12(cid + layer * 11.0 + 4.7);
      float h3 = hash12(cid + layer * 11.0 + 8.3);
      vec2 c = cid + 0.5 + (vec2(h1, h2) - 0.5) * 0.5;
      // grown where it hangs at rest, so the wind never makes a leaf blink
      if (h3 > foliage(c / scale)) continue;
      float rx = (c.x / scale) / AR;
      float heart = smoothstep(0.17, 0.10, rx);                      // the left trunks carry heart leaves
      // leaves hang: tips mostly down, each swinging on its stem
      // each leaf swings on its stem, and flutters quickly once the wind picks up
      float ang = 3.14159 + (h1 - 0.5) * 2.2 + wind * 0.50 * sin(wt * (1.0 + h2) + h3 * TAU) + g * 0.35 * wind
                + 0.18 * wind * wind * sin(wt * (4.0 + 3.0 * h1) + h2 * 9.0);
      float R = 0.50 + 0.22 * h2;
      vec2 q = rot(ang) * (gq - c);
      q.x /= mix(0.5, 1.0, fract(h3 * 5.3));                         // tilted leaves look narrower
      float d = leafD(q, R, heart) / scale;
      cover = max(cover, smoothstep(0.0015, -0.0015, d));
    }
  }
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float sa = uRes.x / uRes.y;
  vec2 p;
  if (sa > AR) p = vec2(uv.x * AR, 0.5 + (uv.y - 0.5) * AR / sa);
  else p = vec2(CX + (uv.x - 0.5) * sa, uv.y);

  float t = uTime;
  float wt = uWindT;
  float wind = uWind;
  float L = clamp(uLight, 0.0, 1.8);
  float g = gust(wt) * wind;
  float rx = p.x / AR, ry = 1.0 - p.y;

  // ------------------------------------------------ the lake: low sun turning it gold
  // light turquoise water (#40E0D0 lightened), a little deeper toward us, white glitter
  vec3 col = mix(vec3(0.52, 0.90, 0.86), vec3(0.30, 0.74, 0.72), smoothstep(0.2, 0.9, ry));
  // ripples: long horizontal bands drifting toward us, finer the farther away
  float dist = 0.35 + 0.65 * ry;                                   // nearer water lower in frame
  vec2 rq = vec2(p.x * 9.0, p.y * 95.0 / dist - wt * 0.9);
  float rip = fbm3(rq + vec2(fbm3(rq * vec2(0.3, 0.1) + wt * 0.05) * 3.0, 0.0));
  col *= 0.68 + 0.50 * rip;
  // bright golden ripple lines where the crests catch the sun
  float crestLine = smoothstep(0.60, 0.68, rip) * smoothstep(0.80, 0.68, rip);
  // the sun's glitter: crests that tilt toward the sun flash, short and wide
  vec2 gq = vec2(p.x * 140.0, p.y * 420.0 / dist);
  vec2 gid = floor(gq);
  vec2 gf = fract(gq) - 0.5;
  float flick = 0.5 + 0.5 * sin(wt * (3.0 + 5.0 * hash12(gid + 2.0)) + hash12(gid) * TAU);
  float crest = step(0.55, hash12(gid + floor(wt * 0.6 + hash12(gid + 5.0) * 7.0)));
  float glit = crest * smoothstep(0.45, 0.0, length(gf * vec2(1.0, 2.2))) * smoothstep(0.3, 0.9, flick);
  glit *= smoothstep(0.38, 0.72, rip);
  // more of it where the sun's path lies, a broad band down the middle-left
  float path = smoothstep(0.75, 0.15, abs(rx - 0.33)) * smoothstep(0.05, 0.25, ry);
  float glint = (glit + crestLine * 0.45) * (0.30 + 0.70 * path) * L;
  col = screen(col, vec3(0.82, 0.92, 0.94) * crestLine * (0.30 + 0.70 * path) * 0.55 * L);
  col = screen(col, vec3(1.0, 0.99, 0.96) * glit * (0.35 + 0.65 * path) * 1.2 * L);
  col = screen(col, vec3(1.0, 0.86, 0.60) * path * 0.10 * L);

  // ------------------------------------------------ the dock: weathered planks catching the sun
  vec2 dq = vec2(rx, ry);
  float dock = step(0.40, rx) * step(rx, 0.60) * smoothstep(0.725, 0.73, ry) * smoothstep(0.82, 0.815, ry - 0.06 * (rx - 0.40));
  float planks = smoothstep(0.02, 0.0, abs(fract(rx * 60.0) - 0.5) - 0.42);
  // the deck catches the low sun, paler than the water; its front edge is in shadow
  float front = smoothstep(0.785, 0.795, ry - 0.06 * (rx - 0.40));
  vec3 dockC = mix(vec3(0.48, 0.52, 0.50), vec3(0.70, 0.74, 0.70), smoothstep(0.73, 0.77, ry)) * (0.65 + 0.40 * L);
  dockC *= 1.0 - 0.30 * planks;
  dockC = mix(dockC, vec3(0.04, 0.07, 0.08), front);
  col = mix(col, dockC, dock);
  float postM = step(0.0, 0.006 - abs(fract((rx - 0.40) * 9.0) - 0.5) / 9.0) * step(0.80, ry) * step(rx, 0.60) * step(0.40, rx);
  col = mix(col, vec3(0.03, 0.06, 0.07), postM);
  glint *= 1.0 - dock;

  // ------------------------------------------------ the silhouettes
  float cover = 0.0;
  float trunkCover = 0.0;
  // trunks: slender ones on the left leaning a little, a thick one in the middle
  for (int k = 0; k < 9; k++) {
    float fk = float(k);
    float x0 = k == 0 ? 0.006 : (k == 1 ? 0.045 : (k == 2 ? 0.098 : (k == 3 ? 0.150 : (k == 4 ? 0.190 : (k == 5 ? 0.252 : (k == 6 ? 0.292 : (k == 7 ? 0.380 : 0.548)))))));
    float w  = k == 0 ? 0.012 : (k == 3 ? 0.024 : (k == 8 ? 0.034 : (k == 1 ? 0.012 : 0.007)));
    float lean = (hash12(vec2(fk, 3.0)) - 0.5) * 0.06 + (k == 7 ? 0.05 : 0.0);
    float topY = k == 8 ? 0.22 : (k == 7 ? 0.30 : 0.0);
    float sway = (0.005 + 0.004 * fk / 8.0) * wind * sin(wt * 0.7 + fk) * ry + g * 0.004 * ry;   // the tops move, roots stay
    float bend = (k == 7 ? 0.03 * sin(ry * 4.0) : 0.006 * sin(ry * 3.0 + fk));
    float xc = x0 + lean * (1.0 - ry) + bend + sway;
    float tr = step(topY, ry) * smoothstep(w * 0.5 + 0.0015, w * 0.5 - 0.0015, abs(rx - xc) * AR / AR);
    trunkCover = max(trunkCover, tr);
  }
  float leafCover = 0.0;
  // leaves in three depths
  leafLayer(p, 26.0, 0.0, wt, wind, g, leafCover);
  leafLayer(p, 17.0, 1.0, wt, wind, g, leafCover);
  leafLayer(p, 11.0, 2.0, wt, wind, g, leafCover);
  // the right side is a near-solid wall, only a few gaps of light in it
  // the dense wall on the right moves with the same wind: its texture drifts and heaves
  vec2 leafShift = vec2(g * 0.012 + sin(wt * 0.7) * 0.007 * wind, cos(wt * 0.55) * 0.005 * wind);
  float wall = smoothstep(0.60, 0.66, rx + leafShift.x * 0.5) * smoothstep(0.45, 0.62, fbm3((p + leafShift) * 9.0) + 0.25);
  leafCover = max(leafCover, wall);
  cover = max(trunkCover, leafCover);
  // the silhouettes are warm near-black, a touch of olive where light spills through
  vec3 sil = mix(vec3(0.025, 0.045, 0.050), vec3(0.06, 0.10, 0.10), vnoise(p * 30.0) * 0.6);
  // sun bleeding round the edges of the leaves nearest the glitter
  // fresh greens for the leaves, light coming through some; trunks a darker green-brown
  float gv = vnoise((p + leafShift) * 9.0) * 0.6 + vnoise((p + leafShift * 1.6) * 40.0) * 0.4;   // the greens shimmer as the leaves turn
  vec3 leafC = mix(vec3(0.12, 0.32, 0.16), vec3(0.30, 0.58, 0.26), gv);
  leafC = mix(leafC, vec3(0.52, 0.76, 0.36), smoothstep(0.70, 0.90, gv) * 0.6);
  leafC = mix(leafC, vec3(0.08, 0.22, 0.12), smoothstep(0.60, 0.75, rx) * 0.45);      // the dense wall on the right sits deeper
  vec3 trunkC = mix(vec3(0.10, 0.14, 0.09), vec3(0.18, 0.22, 0.14), vnoise(p * vec2(80.0, 6.0)));
  col = mix(col, trunkC, trunkCover);
  col = mix(col, leafC, leafCover);
  glint *= 1.0 - cover;

  // ------------------------------------------------ grade: cool, a little faded, like the sea clip
  col = mix(col, vec3(dot(col, vec3(0.299, 0.587, 0.114))) * vec3(0.92, 1.02, 1.04), 0.06);   // a light touch, so the turquoise stays clean
  col *= 0.86 + 0.16 * min(L, 1.4);
  vec2 gp = p * uRes.y / max(uDetail, 0.5);
  col *= 1.0 + (hash12(floor(gp * 0.9)) - 0.5) * 0.05;
  float vig = smoothstep(1.4, 0.3, length((uv - 0.5) * vec2(1.3, 1.0)));
  col *= mix(vec3(0.62, 0.58, 0.54), vec3(1.0), vig);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), clamp(glint, 0.0, 1.0));
}
`;
