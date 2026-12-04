/*
  Iridescent goo, one full-screen fragment pass.

  Every ball is a compact metaball, f = (1 - d^2 / (2r)^2)^3, so a lone ball's
  edge sits exactly at its radius and nothing reaches past 2r. The surface is
  the iso-line F = T. Inside it:

  - each ball carries its own pastel tint (pink, lilac, periwinkle, white),
    blended by f^4 so patches stay distinct and meet in soft seams;
  - the edge band is the tint at full depth, the centre washes toward white,
    which is what makes the bulges read as puffy;
  - some balls carry a thin white contour just inside the edge (the ringed
    droplet in the reference);
  - where two different tints meet, and where the trail piles over itself,
    a thermal ramp (blue, cyan, green, yellow, orange, red) shows through.
    It is driven by the field, so the bands slide as the balls move and
    shrink;
  - a soft halo of the edge tint sits outside the surface, the slight blur
    the reference has on every edge.
*/

export const MAX_BALLS = 64;

export const VERT = `#version 300 es
in vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`;

export const FRAG = `#version 300 es
precision highp float;
#define MAX ${MAX_BALLS}

uniform vec2 u_res;      // css px
uniform float u_px;      // render px per css px
uniform int u_count;
uniform vec4 u_b[MAX];   // x, y, r, rim
uniform vec3 u_c[MAX];   // tint

out vec4 o;

const float T = 0.421875; // (1 - 1/4)^3, a lone ball's edge at d = r

vec3 thermal(float h) {
  vec3 c0 = vec3(0.26, 0.45, 1.00);
  vec3 c1 = vec3(0.24, 0.90, 0.96);
  vec3 c2 = vec3(0.50, 0.96, 0.50);
  vec3 c3 = vec3(0.98, 0.95, 0.44);
  vec3 c4 = vec3(1.00, 0.70, 0.30);
  vec3 c5 = vec3(1.00, 0.38, 0.36);
  h = clamp(h, 0.0, 1.0) * 5.0;
  if (h < 1.0) return mix(c0, c1, h);
  if (h < 2.0) return mix(c1, c2, h - 1.0);
  if (h < 3.0) return mix(c2, c3, h - 2.0);
  if (h < 4.0) return mix(c3, c4, h - 3.0);
  return mix(c4, c5, h - 4.0);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, u_res.y * u_px - gl_FragCoord.y) / u_px;

  float F = 0.0, W = 0.0, rim = 0.0;
  float f1 = 0.0, f2 = 0.0;
  vec3 C = vec3(0.0), c1 = vec3(0.0), c2 = vec3(0.0);

  for (int i = 0; i < MAX; i++) {
    if (i >= u_count) break;
    vec4 b = u_b[i];
    vec2 d = p - b.xy;
    float q = dot(d, d) / max(4.0 * b.z * b.z, 1e-4);
    if (q >= 1.0) continue;
    float f = 1.0 - q;
    f = f * f * f;
    F += f;
    float w = f * f;
    W += w;
    C += w * u_c[i];
    rim += w * b.w;
    if (f > f1) { f2 = f1; c2 = c1; f1 = f; c1 = u_c[i]; }
    else if (f > f2) { f2 = f; c2 = u_c[i]; }
  }

  float x = F / T;                 // 1.0 on the surface
  float aa = fwidth(x) * 1.0 + 0.02;

  vec3 tint = C / max(W, 1e-6);
  rim /= max(W, 1e-6);

  // Edge band at full depth, centre washing toward white.
  vec3 deep = mix(tint, tint * tint, 0.35);
  vec3 pastel = mix(tint, vec3(1.0, 0.98, 1.0), 0.42);
  vec3 col = mix(deep, pastel, smoothstep(1.0, 1.35, x));
  col = mix(col, vec3(0.99, 0.97, 1.0), smoothstep(1.6, 3.2, x) * 0.55);

  // Thin white contour just inside the edge, on ringed balls.
  float line = 1.0 - smoothstep(0.0, aa, abs(x - 1.16));
  col = mix(col, vec3(1.0, 0.97, 1.0), line * rim * 0.9);

  // Thermal seams: where two different tints meet, and where it piles up.
  float s = f2 / max(f1, 1e-5);
  float diff = clamp(length(c1 - c2) * 2.2, 0.0, 1.0);
  float seam = smoothstep(0.12, 1.0, s) * diff;
  float pile = smoothstep(2.0, 3.4, F);
  float h = 0.22 * smoothstep(0.3, 1.0, s) + 0.78 * pile;
  vec3 heat = mix(thermal(h), vec3(1.0), 0.12);
  col = mix(col, heat, clamp(max(seam * 0.7, pile * 0.9), 0.0, 1.0) * smoothstep(1.0, 1.25, x));

  // Surface plus a soft halo of the edge tint.
  float inside = smoothstep(1.0 - aa, 1.0 + aa, x);
  float halo = pow(smoothstep(0.42, 1.0, x), 2.0) * 0.42 * (1.0 - inside);
  vec3 rgb = col * inside + deep * halo;
  o = vec4(rgb, max(inside, halo));
}
`;
