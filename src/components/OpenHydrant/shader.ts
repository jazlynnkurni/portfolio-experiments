// Open hydrant: a summer street, brick row houses on the left, a red hydrant
// on the sidewalk throwing an arc of water up into a backlit sky, kids running
// through it, a rainbow in the mist. Same pipeline as Quiet afternoon: this
// pass paints the scene small, dots.ts rebuilds it out of soft dots.
//
// The painting lives in a 4 : 5 frame (x 0..0.8, y 0..1, y up).
//
// Water physics, kept honest where the eye can tell:
// - Exit speed v follows Bernoulli, v ~ sqrt(pressure), so the arc height
//   v^2 sin^2(a) / 2g grows linearly with pressure: low pressure droops over
//   the hydrant, high pressure throws the arc above the frame.
// - The path is ballistic, p(t) = N + v t + 1/2 g t^2, t is time of flight,
//   and droplets travel along it at that time.
// - A slow jet stays a coherent glassy rope with growing varicose ripples
//   (Plateau-Rayleigh) and breaks up late; a fast jet atomises early into
//   droplets and mist, and the spray cone widens with speed.
// - The rainbow is a circle at a fixed angle around the antisolar point, red
//   outside, violet inside, and only shows where there are droplets in the
//   air and sun to light them. The mist and the bow are fed eased-slowly from
//   the CPU, so the rainbow feathers in as the pressure climbs.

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
uniform float uLight;     // sun strength, 1 default
uniform float uPressure;  // water pressure, 0..2, 1 default, eased quickly
uniform float uMist;      // mist in the air, follows pressure slowly
uniform float uRainbow;   // rainbow strength, follows pressure more slowly still

#define AR 0.8
#define CX 0.4
#define TAU 6.28318530718
#define VPX 0.47
#define VPY 0.60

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

float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * vnoise(p);
    p = M2 * p * 2.03 + 17.1;
    a *= 0.5;
  }
  return s / 0.96875;
}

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

float sdCapsule(vec2 p, vec2 a, vec2 b, float r) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

vec3 screen(vec3 a, vec3 b) {
  return 1.0 - (1.0 - clamp(a, 0.0, 1.0)) * (1.0 - clamp(b, 0.0, 1.0));
}

vec3 hsv(float h, float s, float v) {
  vec3 k = clamp(abs(fract(h + vec3(0.0, 2.0, 1.0) / 3.0) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
  return v * mix(vec3(1.0), k, s);
}

// ---------------------------------------------------------------- a running kid
// Painted from capsules: legs mid-stride, arms pumping, a rim of sun on the
// side facing the light. dir 1 runs right, -1 runs left.
void kid(vec2 p, vec2 foot, float h, float dir, float stride,
         vec3 shirt, vec3 shorts, vec3 skin, float sunK, inout vec3 col, inout float any) {
  vec2 q = (p - foot) / h;
  if (abs(q.x) > 0.6 || q.y < -0.1 || q.y > 1.1) return;
  q.x *= dir;
  q += (vec2(vnoise(q * 28.0), vnoise(q * 28.0 + 7.0)) - 0.5) * 0.02;
  float aa = 0.012;
  vec2 hip = vec2(0.0, 0.46);
  vec2 kF = vec2(0.13 * stride, 0.27), fF = vec2(0.20 * stride, 0.02);
  vec2 kB = vec2(-0.12 * stride, 0.21), fB = vec2(-0.28 * stride, 0.12);
  float legB = min(sdCapsule(q, hip - vec2(0.03, 0.0), kB, 0.045), sdCapsule(q, kB, fB, 0.038));
  float legF = min(sdCapsule(q, hip + vec2(0.03, 0.0), kF, 0.045), sdCapsule(q, kF, fF, 0.038));
  float shoeF = length((q - fF - vec2(0.03, -0.005)) / vec2(1.6, 0.8)) - 0.035;
  float shoeB = length((q - fB - vec2(-0.03, -0.005)) / vec2(1.6, 0.8)) - 0.035;
  vec2 sh = vec2(0.02, 0.76);
  vec2 eB = vec2(-0.15 * stride - 0.03, 0.60), hB = vec2(-0.19 * stride - 0.05, 0.50);
  vec2 eF = vec2(0.16 * stride + 0.06, 0.63), hF = vec2(0.22 * stride + 0.10, 0.71);
  float armB = min(sdCapsule(q, sh - vec2(0.05, 0.0), eB, 0.032), sdCapsule(q, eB, hB, 0.028));
  float armF = min(sdCapsule(q, sh + vec2(0.05, 0.0), eF, 0.032), sdCapsule(q, eF, hF, 0.028));
  float shortsD = sdBox(q - vec2(0.0, 0.47), vec2(0.085, 0.075)) - 0.02;
  float torso = sdBox(q - vec2(0.01, 0.65), vec2(0.072, 0.12)) - 0.035;
  float neck = sdCapsule(q, vec2(0.02, 0.78), vec2(0.03, 0.86), 0.03);
  float head = length((q - vec2(0.035, 0.915)) / vec2(0.92, 1.0)) - 0.085;
  float hair = length((q - vec2(0.02, 0.955)) / vec2(1.0, 0.75)) - 0.08;

  float D = min(min(min(legB, legF), min(armB, armF)), min(min(shortsD, torso), min(neck, head)));
  D = min(D, min(shoeF, shoeB));
  float m = smoothstep(aa, -aa, D);
  if (m <= 0.0) return;

  // light from the upper right: lit side warm, shade side cool
  float side = smoothstep(-0.12, 0.14, (p.x - foot.x) / h);
  vec3 c = skin * 0.8;
  c = mix(c, skin * 0.7, smoothstep(aa, -aa, legB));
  c = mix(c, skin, smoothstep(aa, -aa, legF));
  c = mix(c, vec3(0.92, 0.92, 0.90), smoothstep(aa, -aa, min(shoeF, shoeB)));
  c = mix(c, skin * 0.75, smoothstep(aa, -aa, armB));
  c = mix(c, shorts, smoothstep(aa, -aa, shortsD));
  c = mix(c, shirt, smoothstep(aa, -aa, torso));
  c = mix(c, skin, smoothstep(aa, -aa, min(armF, neck)));
  c = mix(c, skin, smoothstep(aa, -aa, head));
  c = mix(c, vec3(0.08, 0.06, 0.06), smoothstep(aa, -aa, max(hair, head - 0.01)) * step(0.0, q.y - 0.9));
  c *= mix(vec3(0.70, 0.72, 0.86), vec3(1.10, 1.02, 0.92), side * (0.6 + 0.4 * sunK));
  // wet, sunlit rim along the silhouette on the sun side
  float rim = smoothstep(-0.03, -0.005, D) * side;
  c = screen(c, vec3(1.0, 0.92, 0.78) * rim * 0.6 * sunK);
  col = mix(col, c, m);
  any = max(any, m);
}

// a seated grown-up on the stoop, simpler and further away
void sitter(vec2 p, vec2 seat, float h, vec3 shirt, vec3 legsC, vec3 skin, inout vec3 col) {
  vec2 q = (p - seat) / h;
  if (abs(q.x) > 0.8 || q.y < -0.6 || q.y > 1.0) return;
  float torso = sdBox(q - vec2(0.0, 0.28), vec2(0.13, 0.22)) - 0.05;
  float head = length(q - vec2(0.02, 0.68)) - 0.12;
  float thigh = sdCapsule(q, vec2(0.0, 0.02), vec2(0.32, 0.04), 0.09);
  float shin = sdCapsule(q, vec2(0.32, 0.04), vec2(0.34, -0.42), 0.07);
  float arm = sdCapsule(q, vec2(0.08, 0.42), vec2(0.28, 0.12), 0.05);
  float aa = 0.02;
  vec3 c = col;
  c = mix(c, legsC, smoothstep(aa, -aa, min(thigh, shin)));
  c = mix(c, shirt, smoothstep(aa, -aa, torso));
  c = mix(c, skin, smoothstep(aa, -aa, min(arm, head)));
  c = mix(c, vec3(0.08, 0.06, 0.06), smoothstep(aa, -aa, length(q - vec2(0.0, 0.74)) - 0.11) * step(0.7, q.y));
  col = c;
}

// ---------------------------------------------------------------- the water
// One ballistic jet. Writes into col and reports how much mist hangs around
// this pixel (for the rainbow) and how much water is falling here.
void jet(vec2 p, vec2 N, float ang, float v, float g, float groundY, float spreadK,
         float t, float seed, float sunK, inout vec3 col, inout float mistOut, inout float rainOut) {
  if (v < 0.02) return;
  float vx = v * cos(ang), vy = v * sin(ang);
  float tEnd = (vy + sqrt(max(vy * vy + 2.0 * g * (N.y - groundY), 0.0))) / g;

  // nearest point on the parabola: start from the matching x, refine with Newton
  float tau = clamp((p.x - N.x) / max(vx, 1e-3), 0.0, tEnd);
  for (int i = 0; i < 3; i++) {
    vec2 P = N + vec2(vx, vy) * tau + vec2(0.0, -0.5 * g * tau * tau);
    vec2 d1 = vec2(vx, vy - g * tau);
    vec2 r = P - p;
    float f = dot(r, d1);
    float fp = dot(d1, d1) - g * r.y;
    tau = clamp(tau - f / max(fp, 1e-4), 0.0, tEnd);
  }
  vec2 P = N + vec2(vx, vy) * tau + vec2(0.0, -0.5 * g * tau * tau);
  vec2 d1 = vec2(vx, vy - g * tau);
  float spd = length(d1);
  vec2 tg = d1 / spd;
  vec2 nr = vec2(-tg.y, tg.x);
  float n = dot(p - P, nr);
  float al = dot(p - P, tg);
  float s = tau / max(tEnd, 1e-3);

  // distance travelled along the path so far (close to arc length)
  float dist = tau * 0.5 * (v + spd);
  // a slow jet stays a whole rope for a long way; a fast one atomises within
  // a few centimetres, and its spray cone opens wider the faster it goes
  float breakD = mix(0.55, 0.05, smoothstep(0.30, 1.20, v));
  float W = 0.004 + dist * spreadK * (0.4 + 0.9 * smoothstep(0.3, 1.4, v));
  float ends = smoothstep(0.012, 0.0, al) * smoothstep(-0.012, 0.0, al + (tau > 0.0 ? 0.02 : 0.0));
  ends = (tau <= 0.0 || tau >= tEnd) ? smoothstep(0.012, 0.0, abs(al)) : 1.0;

  // The coherent stream. Continuity (flow = area x speed) means it is widest
  // where the water is slowest and thins as gravity speeds it up, so a low
  // pressure gush leaves the outlet fat and heavy and narrows as it falls.
  // Varicose ripples grow along it toward breakup (Plateau-Rayleigh).
  float grow = clamp(dist / max(breakD, 0.02), 0.0, 1.0);
  float ripple = sin(tau * 120.0 - t * 22.0 * max(v, 0.3) + seed) * grow * grow;
  float baseW = 0.011 + 0.010 * (1.0 - smoothstep(0.25, 1.0, v));
  float thin = clamp(sqrt(max(v, 0.05) / max(spd, 0.05)), 0.45, 1.6);
  float coreW = baseW * thin * (1.0 + 0.35 * ripple);
  float coreM = smoothstep(coreW, coreW * 0.55, abs(n)) * smoothstep(breakD + 0.04, breakD - 0.02, dist) * ends;
  // glass, not paint: you see the street through it, slightly brightened and
  // cooled, with bright edges where the light skims the surface and one
  // caustic filament off-centre toward the sun
  float u = n / max(coreW, 1e-4);
  float edgeL = smoothstep(0.45, 0.85, abs(u)) * smoothstep(1.0, 0.85, abs(u));
  float fil = exp(-pow((u - 0.25) / 0.12, 2.0));
  float flowStreak = 0.5 + 0.5 * vnoise(vec2(tau * 60.0 - t * 30.0 * max(v, 0.3), u * 3.0) + seed);
  vec3 through = col * vec3(0.94, 1.0, 1.04) + vec3(0.07, 0.08, 0.09);
  vec3 glassC = mix(through, vec3(0.98, 0.99, 1.0), edgeL * 0.75 + fil * 0.55 * flowStreak);
  col = mix(col, glassC, coreM);
  col = screen(col, vec3(1.0, 0.97, 0.88) * coreM * (fil * flowStreak + edgeL * 0.4) * 0.30 * sunK);

  // where it lands: a foamy splash and rings spreading over the wet ground
  vec2 Lp = N + vec2(vx, vy) * tEnd + vec2(0.0, -0.5 * g * tEnd * tEnd);
  float flow = baseW * max(v, 0.15);
  float sR = 0.012 + 1.6 * flow;
  vec2 sq = (p - Lp) / vec2(1.0, 0.42);  // the ground is foreshortened
  float sd = length(sq);
  float foam = smoothstep(sR, sR * 0.2, sd + (fbm3(sq * 90.0 + vec2(0.0, t * 3.0) + seed) - 0.5) * sR * 0.9);
  foam *= step(Lp.y - 0.02, p.y) * (0.6 + 0.4 * smoothstep(0.0, 0.004, p.y - Lp.y + 0.004)) + step(p.y, Lp.y) * smoothstep(sR * 0.6, 0.0, sd);
  col = screen(col, vec3(0.95, 0.97, 1.0) * clamp(foam, 0.0, 1.0) * 0.75);
  float rings = (0.5 + 0.5 * sin(sd * 140.0 - t * 9.0)) * smoothstep(sR * 4.5, sR, sd) * smoothstep(sR * 0.6, sR * 1.2, sd) * step(p.y, Lp.y + 0.005);
  col = screen(col, vec3(0.80, 0.86, 0.92) * rings * 0.18);

  // droplets riding the path, moving at the time of flight
  float env = exp(-pow(n / W, 2.0) * 1.4) * smoothstep(breakD * 0.6, breakD + 0.06, dist) * smoothstep(1.02, 0.94, s);
  float drops = 0.0;
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    float K = 40.0 + 22.0 * fk;
    vec2 g2 = vec2(tau * K - t * K * 1.7, n * (60.0 + 25.0 * fk) + fk * 0.5);
    vec2 id = floor(g2);
    vec2 f = fract(g2);
    float h1 = hash12(id + seed + fk * 7.0);
    float h2 = hash12(id + seed + 13.0 + fk);
    vec2 c = vec2(0.25 + 0.5 * h1, 0.25 + 0.5 * h2);
    vec2 d = vec2((f.x - c.x) / K * spd * 0.55, (f.y - c.y) / (60.0 + 25.0 * fk)); // streaked along the path
    float r = 0.0022 + 0.0040 * hash12(id + seed + 29.0);
    float dm = smoothstep(r, r * 0.3, length(d)) * step(0.22, hash12(id + seed + 41.0));
    drops = max(drops, dm);
  }
  float glint = drops * env;
  col = screen(col, vec3(0.97, 0.98, 1.0) * glint * (0.75 + 0.35 * sunK));

  // the body of the plume: a soft white mass inside the cone
  float bodyA = env * (0.35 + 0.65 * fbm3(vec2(tau * 9.0 - t * 2.2, n * 40.0) + seed + 9.0));
  col = screen(col, vec3(0.92, 0.94, 0.97) * bodyA * (0.30 + 0.25 * min(v, 1.4)) * (0.7 + 0.3 * sunK));
  // mist: fine spray around the path, more of it the harder the water
  float mf = fbm3(vec2(tau * 5.0 - t * 1.1, n * 22.0) + seed);
  float mistEnv = exp(-pow(n / (W * 2.4 + 0.004), 2.0)) * smoothstep(breakD * 0.5, breakD + 0.15, dist) * smoothstep(1.1, 0.85, s);
  float mistA = mistEnv * smoothstep(0.32, 0.72, mf) * uMist;
  col = screen(col, vec3(0.95, 0.96, 0.98) * mistA * (0.40 + 0.25 * sunK));
  // the wider veil drifting off the arc, where a rainbow can live
  float veil = exp(-pow(n / (W * 4.5 + 0.03), 2.0)) * smoothstep(0.10, 0.35, dist) * smoothstep(1.2, 0.8, s);
  mistOut = max(mistOut, veil * (0.5 + 0.5 * fbm3(vec2(tau * 2.0 - t * 0.3, n * 6.0) + seed + 3.0)) * uMist);

  // water raining down from the far side of the arc
  float tApex = vy / g;
  float xA = N.x + vx * tApex;
  float xE = N.x + vx * tEnd;
  if (p.x > xA - 0.05 && p.x < xE + 0.05 && tEnd > tApex) {
    float tx = clamp((p.x - N.x) / max(vx, 1e-3), 0.0, tEnd);
    float yArc = N.y + vy * tx - 0.5 * g * tx * tx;
    float under = smoothstep(0.0, 0.03, yArc - p.y) * smoothstep(groundY - 0.03, groundY + 0.05, p.y);
    float across = smoothstep(xA - 0.05, xA + 0.08, p.x) * smoothstep(xE + 0.05, xE - 0.02, p.x);
    rainOut = max(rainOut, under * across);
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
  // no cursor: the scene holds still and only the water and light live
  vec2 m = vec2(0.0);
  vec2 parK = vec2(0.0);
  float L = uLight;
  float sunK = clamp(L, 0.0, 1.6);
  float P = uPressure;
  // the sun sits up behind the spray
  vec2 sunPos = vec2(0.52 + m.x * 0.14, 1.12 + m.y * 0.04);

  // ------------------------------------------------ brushwork field
  float flowA = 1.05 + (fbm3(p * 1.4 + 3.0) - 0.5) * 1.3;
  vec2 fd = vec2(cos(flowA), sin(flowA));
  vec2 fn = vec2(-fd.y, fd.x);
  vec2 sp = vec2(dot(p, fd), dot(p, fn));
  float strokeN = vnoise(vec2(sp.x * 16.0, sp.y * 95.0));
  float strokeJ = vnoise(vec2(sp.x * 7.0, sp.y * 38.0) + 11.0);
  float dab = vnoise(p * 34.0 + 5.0);
  float wobble = vnoise(vec2(sp.x * 12.0, sp.y * 40.0) + 3.0);
  vec2 bp = p + fn * (wobble - 0.5) * 0.004 + fd * (dab - 0.5) * 0.004;

  // ------------------------------------------------ sky
  vec2 ps = bp + parK * 1.6;
  vec3 col = mix(vec3(0.74, 0.82, 0.92), vec3(0.18, 0.42, 0.86), smoothstep(0.58, 1.0, ps.y));
  col = mix(col, vec3(0.46, 0.66, 0.90), smoothstep(0.6, 0.85, fbm3(ps * 3.0 + 1.0)) * 0.25);
  float sunD = length((ps - sunPos) * vec2(1.0, 1.15));
  col = screen(col, vec3(1.0, 0.97, 0.88) * exp(-sunD * 3.2) * 0.95 * sunK);
  // telephone wires sagging across the sky
  for (int w = 0; w < 3; w++) {
    float fw = float(w);
    float x0 = 0.30, y0 = 0.96 - fw * 0.025;
    float xx = ps.x - x0;
    float yw = y0 - 0.10 * (xx * xx) * (1.0 + fw * 0.3) + 0.02 * xx;
    float wm = smoothstep(0.0022, 0.0006, abs(ps.y - yw)) * step(0.0, xx) * smoothstep(0.8, 0.5, xx);
    col = mix(col, vec3(0.16, 0.16, 0.18), wm * 0.8);
  }

  // ------------------------------------------------ right side: backlit row going away
  vec2 pr = bp + parK * 1.0;
  float tR = (pr.x - VPX) / (AR - VPX);
  float zR = 1.0 / max(pr.x - VPX + 0.015, 0.001);
  float steps = floor(zR * 0.35);
  float roofR = VPY + (0.86 - VPY) * tR + 0.02 * (hash12(vec2(steps, 3.0)) - 0.5) * tR;
  float baseR = VPY + (0.46 - VPY) * tR;
  float inR = step(VPX, pr.x) * smoothstep(roofR + 0.003, roofR - 0.003, pr.y);
  vec3 bR = mix(vec3(0.34, 0.30, 0.30), vec3(0.52, 0.44, 0.40), fbm(vec2(zR * 0.8, pr.y * 30.0)));
  float winR = step(0.35, fract(zR * 0.9)) * step(fract(zR * 0.9), 0.7)
             * step(0.25, fract((pr.y - baseR) / max(roofR - baseR, 0.01) * 4.0)) * step(fract((pr.y - baseR) / max(roofR - baseR, 0.01) * 4.0), 0.7);
  bR = mix(bR, vec3(0.20, 0.20, 0.24), winR * 0.6);
  // haze: the far end dissolves into bright air
  bR = mix(bR, vec3(0.86, 0.88, 0.90), smoothstep(0.55, 0.0, tR) * 0.8);
  col = mix(col, bR, inR);

  // ------------------------------------------------ left side: sunlit brick row houses
  vec2 pl = bp + parK * 0.6;
  float tL = (VPX - pl.x) / VPX;
  float roofL = VPY + (1.08 - VPY) * tL;
  float baseL = VPY + (0.44 - VPY) * tL;
  float inL = step(pl.x, VPX) * smoothstep(roofL + 0.003, roofL - 0.003, pl.y) * step(baseL - 0.01, pl.y);
  float vL = clamp((pl.y - baseL) / max(roofL - baseL, 0.001), 0.0, 1.0);
  float zL = 1.0 / max(VPX - pl.x + 0.03, 0.001);
  float house = floor(zL * 0.55);
  float hx = fract(zL * 0.55);
  float hh = hash12(vec2(house, 7.0));
  vec3 brick = mix(vec3(0.50, 0.22, 0.17), vec3(0.66, 0.34, 0.24), hh);
  brick = mix(brick, vec3(0.78, 0.70, 0.58), step(0.8, hh) * 0.7); // the odd painted front
  float mortar = smoothstep(0.85, 0.95, fract(vL * 70.0)) * 0.25;
  brick = mix(brick, vec3(0.80, 0.74, 0.66), mortar);
  brick *= 0.85 + 0.3 * fbm(vec2(zL * 2.0, vL * 12.0));
  // windows in two rows, white frames
  float wCol = smoothstep(0.30, 0.32, hx) * smoothstep(0.62, 0.60, hx);
  float wRow = smoothstep(0.52, 0.54, vL) * smoothstep(0.68, 0.66, vL) + smoothstep(0.74, 0.76, vL) * smoothstep(0.90, 0.88, vL);
  float frame = clamp(wCol * wRow, 0.0, 1.0);
  float pane = smoothstep(0.33, 0.35, hx) * smoothstep(0.59, 0.57, hx) * (smoothstep(0.54, 0.56, vL) * smoothstep(0.66, 0.64, vL) + smoothstep(0.76, 0.78, vL) * smoothstep(0.88, 0.86, vL));
  brick = mix(brick, vec3(0.92, 0.90, 0.86), frame);
  brick = mix(brick, mix(vec3(0.10, 0.11, 0.14), vec3(0.50, 0.62, 0.78), smoothstep(0.6, 0.9, vL) * 0.5), pane);
  // awnings over the doors, some striped
  float awn = smoothstep(0.38, 0.40, vL) * smoothstep(0.47, 0.45, vL) * smoothstep(0.05, 0.08, hx) * smoothstep(0.55, 0.52, hx);
  vec3 awnC = mix(vec3(0.86, 0.84, 0.78), vec3(0.30, 0.50, 0.40), step(0.5, fract(hx * 10.0)) * step(0.4, hh));
  brick = mix(brick, awnC * (0.8 + 0.3 * (vL - 0.38) * 10.0), awn);
  // doors and stoops
  float door = smoothstep(0.10, 0.12, hx) * smoothstep(0.24, 0.22, hx) * step(vL, 0.37) * step(0.12, vL);
  brick = mix(brick, vec3(0.16, 0.12, 0.11), door);
  float stoop = step(vL, 0.13);
  vec3 stoopC = mix(vec3(0.62, 0.58, 0.52), vec3(0.78, 0.74, 0.66), step(0.5, fract(vL * 30.0)));
  brick = mix(brick, stoopC, stoop);
  // the sun rakes across them, a little shade low down
  brick *= mix(0.78, 1.0, smoothstep(0.1, 0.5, vL)) * (0.80 + 0.25 * sunK);
  col = mix(col, brick, inL);

  // grown-ups sitting on a stoop
  sitter(bp + parK * 0.6, vec2(0.05, 0.50), 0.07, vec3(0.92, 0.90, 0.88), vec3(0.20, 0.22, 0.30), vec3(0.42, 0.28, 0.20), col);
  sitter(bp + parK * 0.6, vec2(0.12, 0.51), 0.065, vec3(0.80, 0.24, 0.20), vec3(0.18, 0.18, 0.22), vec3(0.38, 0.24, 0.18), col);

  // telephone pole
  vec2 pp = bp + parK * 0.9;
  float pole = smoothstep(0.006, 0.003, abs(pp.x - 0.30 - (pp.y - 0.6) * 0.01)) * step(0.585, pp.y);
  float bar = smoothstep(0.003, 0.0015, abs(pp.y - 0.955)) * smoothstep(0.045, 0.04, abs(pp.x - 0.30));
  col = mix(col, vec3(0.22, 0.17, 0.14), max(pole, bar));

  // ------------------------------------------------ the ground: sidewalk and wet street
  float gDepth = mix(0.4, -0.5, smoothstep(0.6, 0.0, bp.y));
  vec2 pg = bp + parK * gDepth;
  float baseHere = pg.x < VPX ? VPY + (0.44 - VPY) * (VPX - pg.x) / VPX : VPY + (0.46 - VPY) * (pg.x - VPX) / (AR - VPX);
  float ground = smoothstep(baseHere + 0.003, baseHere - 0.003, pg.y);
  float zG = 1.0 / max(VPY - pg.y + 0.02, 0.01);  // depth, grows toward the horizon
  float curbX = 0.06 + (VPX - 0.06) * clamp(pg.y / VPY, 0.0, 1.0);
  float side = smoothstep(curbX + 0.002, curbX - 0.002, pg.x);
  // sidewalk: warm concrete, slabs, darker where wet
  vec3 walk = mix(vec3(0.52, 0.48, 0.43), vec3(0.68, 0.63, 0.56), fbm(vec2(pg.x * 8.0, zG * 2.0)));
  walk *= 1.0 - 0.18 * smoothstep(0.92, 0.98, fract(zG * 1.2));
  walk = mix(walk, walk * 0.62, smoothstep(0.45, 0.7, fbm3(pg * 7.0 + 2.0)) * (0.4 + 0.4 * uMist));
  // wet asphalt that mirrors the bright air and the sun
  vec3 road = mix(vec3(0.13, 0.13, 0.15), vec3(0.24, 0.24, 0.26), fbm(vec2((pg.x - VPX) * zG * 3.0, zG * 3.0)));
  float near = smoothstep(VPY, 0.0, pg.y);
  vec3 skyRefl = mix(vec3(0.70, 0.76, 0.84), vec3(0.40, 0.52, 0.70), near);
  road = mix(road, skyRefl, 0.22 + 0.18 * smoothstep(0.35, 0.7, fbm3(vec2(pg.x * 6.0, zG * 1.5))));
  float streakX = sunPos.x + (VPY - pg.y) * 0.12;
  float streak = exp(-abs(pg.x - streakX) / (0.02 + (VPY - pg.y) * 0.18)) * smoothstep(VPY + 0.01, VPY - 0.08, pg.y);
  road = screen(road, vec3(1.0, 0.95, 0.85) * streak * 0.65 * sunK);
  // sun glints on the wet street
  vec2 gq = vec2(pg.x * 160.0, zG * 30.0);
  float gl = step(0.985, hash12(floor(gq))) * smoothstep(0.35, 0.0, length(fract(gq) - 0.5));
  gl *= 0.5 + 0.5 * sin(t * (2.0 + 3.0 * hash12(floor(gq) + 3.0)) + hash12(floor(gq)) * TAU);
  road = screen(road, vec3(1.0, 0.98, 0.92) * gl * (0.4 + 0.6 * streak) * sunK);
  vec3 gC = mix(road, walk, side);
  // yellow painted curb face along the edge
  float curbW = 0.004 + (VPY - pg.y) * 0.0 + (1.0 - pg.y / VPY) * 0.012;
  float curb = smoothstep(curbW, curbW * 0.4, abs(pg.x - curbX - curbW * 0.6));
  gC = mix(gC, mix(vec3(0.80, 0.62, 0.16), vec3(0.95, 0.80, 0.30), vnoise(pg * 80.0)), curb);
  col = mix(col, gC, ground);
  // distant small figures playing near the end of the street
  for (int k = 0; k < 7; k++) {
    float fk = float(k);
    float fx = 0.40 + 0.05 * fk + 0.02 * hash12(vec2(fk, 1.0));
    float fy = 0.54 - 0.03 * hash12(vec2(fk, 2.0)) - 0.02 * step(4.5, fk);
    float fh = 0.05 + 0.03 * hash12(vec2(fk, 3.0));
    vec2 q = (bp + parK * 0.5 - vec2(fx, fy)) / fh;
    float body = sdCapsule(q, vec2(0.0, 0.15), vec2(0.0, 0.62), 0.14);
    float legs = min(sdCapsule(q, vec2(0.0, 0.3), vec2(0.12, 0.0), 0.06), sdCapsule(q, vec2(0.0, 0.3), vec2(-0.12, 0.02), 0.06));
    float hd = length(q - vec2(0.0, 0.82)) - 0.12;
    float fm = smoothstep(0.04, -0.04, min(min(body, legs), hd));
    vec3 fc = mix(vec3(0.30, 0.22, 0.20), vec3(0.75, 0.30, 0.25), step(0.6, hash12(vec2(fk, 5.0))));
    fc = mix(fc, vec3(0.86, 0.88, 0.90), 0.45); // in the haze
    col = mix(col, fc, fm);
  }

  // ------------------------------------------------ props: shoes and the hydrant wrench
  vec2 pk = bp + parK * -0.2;
  for (int k = 0; k < 4; k++) {
    float fk = float(k);
    vec2 sc = vec2(0.18 + 0.035 * fk + (k > 1 ? 0.05 : 0.0), 0.225 + 0.01 * mod(fk, 2.0));
    vec2 q = rot(0.3 * (fk - 1.5)) * (pk - sc);
    float shoe = length(q / vec2(0.022, 0.009)) - 1.0;
    float sole = smoothstep(0.004, 0.0, abs(q.y + 0.007)) * step(shoe, 0.0);
    float sm = smoothstep(0.08, -0.08, shoe);
    col *= 1.0 - 0.25 * smoothstep(0.6, -0.2, length((pk - sc - vec2(-0.004, -0.008)) / vec2(0.03, 0.01)) - 1.0) * (1.0 - sm);
    col = mix(col, mix(vec3(0.90, 0.90, 0.88), vec3(0.20, 0.20, 0.22), step(1.5, fk) * 0.6), sm);
    col = mix(col, vec3(0.98, 0.98, 0.96), sole * 0.5);
  }
  float wrench = min(sdCapsule(pk, vec2(0.025, 0.155), vec2(0.150, 0.030), 0.010),
                     sdCapsule(pk, vec2(0.150, 0.030), vec2(0.185, 0.050), 0.012));
  float wrenchM = smoothstep(0.002, -0.002, wrench);
  col *= 1.0 - 0.3 * smoothstep(0.02, 0.0, wrench) * (1.0 - wrenchM);
  col = mix(col, mix(vec3(0.78, 0.60, 0.12), vec3(0.98, 0.84, 0.30), smoothstep(-0.01, 0.006, -wrench + 0.004 * (pk.x - pk.y))), wrenchM);

  // ------------------------------------------------ the hydrant
  vec2 ph = bp + parK * 0.15;
  vec2 hb = vec2(0.150, 0.265);           // foot on the sidewalk
  vec2 hq = ph - hb;
  float body = sdBox(hq - vec2(0.0, 0.095), vec2(0.030, 0.085)) - 0.004;
  float foot = sdBox(hq - vec2(0.0, 0.008), vec2(0.040, 0.010)) - 0.003;
  float collar = sdBox(hq - vec2(0.0, 0.180), vec2(0.036, 0.007)) - 0.002;
  float dome = length((hq - vec2(0.0, 0.188)) / vec2(1.0, 0.85)) - 0.030;
  float cap = sdBox(hq - vec2(0.0, 0.226), vec2(0.008, 0.008));
  float nozzle = sdBox(hq - vec2(0.040, 0.135), vec2(0.014, 0.012)) - 0.002;
  float nozzleL = sdBox(hq - vec2(-0.038, 0.135), vec2(0.010, 0.011)) - 0.002;
  float hD = min(min(min(body, foot), min(collar, dome)), min(min(cap, nozzle), nozzleL));
  float hM = smoothstep(0.002, -0.002, hD);
  // round body shading: light from upper right, a hot rim, wet shine
  float rnd = clamp(hq.x / 0.034, -1.0, 1.0);
  vec3 red = mix(vec3(0.42, 0.06, 0.05), vec3(0.88, 0.20, 0.12), smoothstep(-1.0, 0.6, rnd));
  red = mix(red, vec3(1.0, 0.62, 0.48), smoothstep(0.55, 0.95, rnd) * 0.6 * sunK);
  red = mix(red, vec3(0.30, 0.04, 0.04), smoothstep(0.008, 0.0, abs(hq.y - 0.172)) * 0.6);
  red *= 0.9 + 0.2 * vnoise(hq * 200.0);
  col *= 1.0 - 0.35 * smoothstep(0.03, 0.0, length((ph - hb - vec2(-0.03, -0.004)) / vec2(2.2, 0.5)) - 0.02) * (1.0 - hM);
  col = mix(col, red, hM);

  // ------------------------------------------------ kids running through it
  float kidM = 0.0;
  vec2 pkd = bp + parK * 0.2;
  // their shadows fall toward us on the wet street
  float sh1 = length((pkd - vec2(0.50, 0.205)) / vec2(0.09, 0.016)) - 1.0;
  float sh2 = length((pkd - vec2(0.40, 0.325)) / vec2(0.06, 0.010)) - 1.0;
  float sh3 = length((pkd - vec2(0.62, 0.415)) / vec2(0.045, 0.008)) - 1.0;
  col *= 1.0 - 0.35 * smoothstep(0.5, -0.5, min(min(sh1, sh2), sh3));
  kid(pkd, vec2(0.625, 0.415), 0.185, 1.0, 0.8, vec3(0.30, 0.30, 0.34), vec3(0.78, 0.18, 0.16), vec3(0.42, 0.26, 0.18), sunK, col, kidM);
  kid(pkd, vec2(0.405, 0.33), 0.25, -1.0, 0.9, vec3(0.20, 0.20, 0.22), vec3(0.18, 0.18, 0.20), vec3(0.36, 0.22, 0.16), sunK, col, kidM);
  kid(pkd, vec2(0.52, 0.215), 0.34, -1.0, 1.0, vec3(0.86, 0.78, 0.62), vec3(0.14, 0.14, 0.16), vec3(0.48, 0.30, 0.20), sunK, col, kidM);

  // ------------------------------------------------ the water
  float pr2 = max(P, 0.0);
  float v = 0.95 * sqrt(pr2); // steady: a hydrant at a given pressure throws a steady arc
  float mistAll = 0.0, rain = 0.0;
  vec2 pw = bp + parK * 0.3;
  // main stream from the top outlet, steep and up toward the sun
  jet(pw, hb + vec2(0.026, 0.205), 1.15, v, 1.0, 0.27, 0.15, t, 0.0, sunK, col, mistAll, rain);
  // the side outlet, a low flat fan
  jet(pw, hb + vec2(0.055, 0.135), -0.05, 0.36 * sqrt(pr2), 1.0, 0.25, 0.28, t, 17.0, sunK, col, mistAll, rain);

  // at high pressure the spray hangs over the street in a drifting cloud and
  // rains down on the kids; this is where the rainbow lives
  float hiMist = clamp((uMist - 0.55) / 0.45, 0.0, 1.0);
  float cloudRegion = smoothstep(0.28, 0.55, p.x) * smoothstep(0.28, 0.45, p.y) * smoothstep(1.08, 0.78, p.y);
  float cloudN = fbm3(p * vec2(4.0, 3.0) + vec2(-t * 0.05, t * 0.02));
  float cloud = cloudRegion * smoothstep(0.30, 0.75, cloudN) * hiMist;
  col = screen(col, vec3(0.95, 0.96, 0.98) * cloud * 0.32 * (0.7 + 0.3 * sunK));
  mistAll = max(mistAll, cloud * 1.3 + cloudRegion * hiMist * 0.25);
  rain = max(rain, cloudRegion * hiMist * smoothstep(0.80, 0.45, p.y));

  // rain falling out of the arc onto the street and the kids
  vec2 rq = vec2(pw.x * 150.0, pw.y * 16.0 + t * 7.0);
  vec2 rid = floor(rq);
  vec2 rf = fract(rq);
  float rh = hash12(rid);
  float streakR = smoothstep(0.18, 0.0, abs(rf.x - 0.5 - (rh - 0.5) * 0.4)) * smoothstep(0.0, 0.4, rf.y) * smoothstep(1.0, 0.6, rf.y) * step(0.55, rh);
  float rainA = rain * streakR * smoothstep(0.1, 0.8, uMist + 0.3 * P);
  col = screen(col, vec3(0.92, 0.95, 1.0) * rainA * (0.55 + 0.3 * sunK));
  // splashes where it lands: a bright, soft bloom on the wet street
  float splash = rain * smoothstep(0.32, 0.26, pw.y) * fbm3(pw * 40.0 + vec2(0.0, t * 2.0));
  col = screen(col, vec3(0.95, 0.96, 1.0) * splash * 0.35 * uMist);

  // the rainbow: a circle around the antisolar point, red outside, violet inside
  vec2 anti = vec2(-0.06, -0.20) - m * vec2(0.06, 0.03);
  float bowR = 0.98;
  float dr = (length(p - anti) - bowR) / 0.05;
  float bowBand = smoothstep(1.25, 0.75, abs(dr));
  vec3 bowC = hsv(mix(0.78, 0.0, clamp(dr * 0.5 + 0.5, 0.0, 1.0)), 0.72, 1.0);
  float bowMist = clamp(mistAll * 2.0 + cloudRegion * 0.55 * uMist, 0.0, 1.0);
  // light refracting through moving droplets: the bow brightens and thins
  // slowly as denser and sparser spray drifts through it
  float drift = 0.55 + 0.45 * fbm3(p * vec2(5.0, 4.0) + vec2(t * 0.07, -t * 0.045));
  float bow = bowBand * bowMist * uRainbow * clamp(sunK, 0.0, 1.2) * drift;
  col = screen(col, bowC * bow * 1.0);
  // and its faint outer twin, colours reversed
  float dr2 = (length(p - anti) - bowR * 1.18) / 0.06;
  vec3 bowC2 = hsv(mix(0.0, 0.78, clamp(dr2 * 0.5 + 0.5, 0.0, 1.0)), 0.45, 1.0);
  col = screen(col, bowC2 * smoothstep(1.2, 0.7, abs(dr2)) * bowMist * uRainbow * clamp(sunK, 0.0, 1.2) * 0.14);

  // ------------------------------------------------ air, paint and paper
  // summer haze over the far street
  col = mix(col, vec3(0.88, 0.89, 0.90), smoothstep(0.30, 0.0, length((p - vec2(VPX, VPY)) * vec2(1.0, 2.2))) * 0.35);
  // overall light, a warm summer grade
  col *= 0.72 + 0.28 * min(L, 1.5);
  col *= mix(vec3(1.0), vec3(1.06, 1.0, 0.90), clamp(sunK, 0.0, 1.0) * 0.8);
  col *= 1.0 + (strokeJ - 0.5) * 0.07;
  col += vec3(0.02, 0.0, -0.015) * (strokeN - 0.5);
  col *= 1.0 + (strokeN - 0.5) * 0.05;
  vec2 gp = p * uRes.y / max(uDetail, 0.5);
  float grain = hash12(floor(gp * 0.9)) - 0.5;
  float fibre = vnoise(rot(0.6) * p * vec2(420.0, 60.0)) - 0.5;
  col *= 1.0 + grain * 0.04 + fibre * 0.025;
  float vig = smoothstep(1.3, 0.35, length((uv - 0.5) * vec2(1.0, 1.1)));
  col *= mix(vec3(0.82, 0.80, 0.84), vec3(1.0), vig);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
