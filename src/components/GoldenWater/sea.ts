// Sea glitter: a square close-up of the open sea in sun. Deep teal-slate water,
// near-black wave troughs, choppy waves rolling toward us, and a field of
// white glitter where tiny facets of the surface catch the sun, each glint a
// small star. From a 4.4 s clip; the motion is the waves themselves.
// Frame 1 : 1 (x 0..1, y 0..1, y up). Alpha carries the glitter, which the
// star dots pass turns into bokeh and six-ray stars.

export const SEA_FRAG = /* glsl */ `
precision highp float;

uniform vec2  uRes;
uniform float uTime;
uniform float uDetail;
uniform float uLight;   // sun strength, 1 default
uniform float uWind;    // how choppy and how fast the sea moves, 1 default
uniform float uWindT;   // wind clock, integrated on the CPU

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

vec3 screen(vec3 a, vec3 b) {
  return 1.0 - (1.0 - clamp(a, 0.0, 1.0)) * (1.0 - clamp(b, 0.0, 1.0));
}

// the sea surface: irregular chop, not waves in rows. A noise field stretched
// along the horizon (swells are wider than they are deep) rolling toward us,
// warped so no two swells match, with small chop riding on top.
float sea(vec2 P, float t, float chop) {
  vec2 q = vec2(P.x * 0.55, P.y * 1.7 - t * 0.55);
  q += 0.9 * (vec2(vnoise(q * 0.5 + vec2(t * 0.08, 0.0)), vnoise(q * 0.5 + vec2(5.0, -t * 0.06))) - 0.5);
  float h = 0.0, a = 0.55;
  for (int i = 0; i < 4; i++) {
    h += a * vnoise(q);
    q = q * 2.03 + vec2(7.1, 3.3) + vec2(t * 0.20, -t * 0.12) * float(i);
    q.x *= 0.85;
    a *= 0.5;
  }
  h += chop * 0.10 * (vnoise(P * 12.0 + vec2(t * 0.8, -t * 0.6)) - 0.5);
  return h * 2.2;      // keeps the same 0..~2.2 range the shading expects
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = uv;                               // the panel is square
  float wt = uWindT;
  float t = uTime;
  float L = clamp(uLight, 0.0, 1.8);
  float chop = 0.6 + 0.6 * uWind;

  // looking down at the water at an angle: farther (higher in frame) water is
  // foreshortened, so its waves crowd together
  float depth = mix(1.0, 2.6, p.y);
  vec2 P = vec2((p.x - 0.5) * depth * 3.0, p.y * 3.2 + p.y * p.y * 2.2);

  float e = 0.012;
  float h0 = sea(P, wt, chop);
  float hx = sea(P + vec2(e, 0.0), wt, chop);
  float hy = sea(P + vec2(0.0, e), wt, chop);
  vec3 n = normalize(vec3(-(hx - h0) / e * 0.07, -(hy - h0) / e * 0.09, 1.0));
  float hn = clamp(h0 / 2.2, 0.0, 1.0);                    // the swell's height, 0 trough to 1 crest

  // teal faces, near-black troughs
  float face = clamp(n.y * 1.6 + 0.5, 0.0, 1.0);
  // turquoise: dark cyan (#008B8B) in the shadowed faces up to turquoise (#30D5C8)
  vec3 col = mix(vec3(0.0, 0.42, 0.44), vec3(0.19, 0.80, 0.75), face);
  col = mix(col, vec3(0.0, 0.17, 0.20), smoothstep(0.50, 0.36, hn) * 0.90);              // the troughs go deep cyan, not black
  col = mix(col, vec3(0.25, 0.86, 0.82), smoothstep(0.62, 0.85, hn) * 0.35);              // crests lift toward turquoise
  col = mix(col, vec3(0.25, 0.88, 0.85), smoothstep(0.80, 1.0, face) * 0.40);     // aqua where the far faces catch the sky

  // the glitter: the sun is up ahead, so facets tilted back toward us flash.
  // A broad sheen, then sharp sparkles from tiny facets on it.
  vec3 sunDir = normalize(vec3(0.15, 0.85, 0.50));
  vec3 view = vec3(0.0, -0.55, 0.85);
  vec3 hv = normalize(sunDir + normalize(view));
  float spec = max(dot(n, hv), 0.0);
  float sheen = pow(spec, 40.0);
  vec2 sg = vec2(P.x * 26.0, P.y * 34.0);
  vec2 sid = floor(sg);
  vec2 sf = fract(sg) - 0.5;
  float facet = step(0.42, hash12(sid + floor(wt * 3.0 + hash12(sid) * 10.0)));
  float spark = facet * smoothstep(0.30, 0.04, length(sf)) * smoothstep(0.48, 0.66, hn) * smoothstep(0.30, 0.60, face);   // glitter rides the upper slopes of the swell
  spark *= 0.6 + 0.4 * sin(t * (4.0 + 6.0 * hash12(sid + 2.0)) + hash12(sid) * TAU);
  float glit = clamp(spark * 2.4 + sheen * 0.35, 0.0, 1.0) * L;
  col = screen(col, vec3(1.0, 0.99, 0.96) * glit);

  // grade: cool and a little faded, like the clip
  col = mix(col, vec3(dot(col, vec3(0.299, 0.587, 0.114))) * vec3(0.92, 1.02, 1.04), 0.05);
  col *= 0.88 + 0.14 * min(L, 1.4);
  vec2 gp = p * uRes.y / max(uDetail, 0.5);
  col *= 1.0 + (hash12(floor(gp * 0.9)) - 0.5) * 0.05;
  float vig = smoothstep(1.2, 0.35, length(uv - 0.5));
  col *= mix(0.72, 1.0, vig);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), clamp(spark * 1.6 * L, 0.0, 1.0));
}
`;
