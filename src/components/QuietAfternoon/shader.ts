// Quiet afternoon: one sleeper in the middle of a wide bed under an oversized
// pink and lavender duvet. Behind the bed a dark olive headboard, a window onto
// a bright green garden with potted plants on the ledge outside, and green
// sheers on both sides. Sun comes through the leaves and lands on the duvet as
// round, cream-cored coins with peach and lavender fringes.
//
// Everything is painted procedurally in one fragment pass. The painting lives
// in a 1.5 : 1 frame (x 0..1.5, y 0..1, y up); the reference composition sits
// in its middle (x 0.18..1.32) and the extra width is more curtain and floor.
// The frame is cover-fit to the viewport.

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
uniform vec2  uMouse;   // eased cursor, -1..1, (0,0) at rest
uniform float uDetail;  // render scale, keeps the paper grain a fixed size
uniform float uLight;   // sun strength from the slider, 1 is the default
uniform float uWind;    // how much the leaves move, 0 still, 1 default
uniform float uWindT;   // wind clock, integrated on the CPU so a slider change never jumps

#define AR 1.5
#define CX 0.75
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

vec3 screen(vec3 a, vec3 b) {
  // clamped, so a strong Light setting can never flip a channel (that was the cyan)
  return 1.0 - (1.0 - clamp(a, 0.0, 1.0)) * (1.0 - clamp(b, 0.0, 1.0));
}

// ---------------------------------------------------------------- time shapes
// Sums of incommensurate sines: smooth, never visibly repeating.
float gust(float t) {
  return sin(t * 0.23) * 0.5 + sin(t * 0.371 + 1.3) * 0.3 + sin(t * 0.713 + 2.1) * 0.2;
}

float breath01(float t) {
  float ph = t * 1.32 + 0.35 * sin(t * 0.13) + 0.22 * sin(t * 0.051 + 2.0);
  float b = 0.5 + 0.5 * sin(ph);
  return b * b * (3.0 - 2.0 * b);
}

// ---------------------------------------------------------------- the garden
vec3 garden(vec2 fp, float t) {
  float f1 = fbm(fp * vec2(4.0, 3.4) + vec2(0.0, t * 0.008));
  float f2 = fbm(fp * 10.0 + f1 * 2.2 + vec2(t * 0.012, -t * 0.009));
  vec3 sky = mix(vec3(0.97, 0.98, 0.78), vec3(0.42, 0.70, 0.80), smoothstep(0.5, 0.75, fbm3(fp * 3.0 + 2.0)));
  float dens = f1 * 0.8 + f2 * 0.45 + 0.08 + 0.12 * smoothstep(0.82, 0.72, fp.y);
  float leafM = smoothstep(0.52, 0.60, dens);
  vec3 fol = mix(vec3(0.12, 0.38, 0.22), vec3(0.36, 0.68, 0.22), smoothstep(0.35, 0.7, f2));
  fol = mix(fol, vec3(0.76, 0.90, 0.28), smoothstep(0.55, 0.8, f2 + 0.3 * (fbm3(fp * 3.0 + vec2(t * 0.02, 0.0)) - 0.5)));
  fol = mix(fol, vec3(0.98, 0.95, 0.52), smoothstep(0.80, 0.95, f2) * 0.7);
  fol = mix(fol, vec3(0.62, 0.86, 0.26), smoothstep(0.80, 0.70, fp.y) * 0.45); // sunny lawn low down
  return mix(sky, fol, leafM);
}

// ---------------------------------------------------------------- duvet relief
float duvetH(vec2 p, float br) {
  float u = p.x - CX;
  // the body underneath, a ridge that widens toward us in perspective
  float w = 0.055 + max(0.0, 0.52 - p.y) * 0.22;
  float bx = (u - 0.04 * smoothstep(0.3, 0.0, p.y)) / w;
  float body = exp(-bx * bx * 1.6) * smoothstep(0.53, 0.46, p.y);
  // chest, rises and settles with the breath
  float chest = exp(-pow((p.y - 0.455) / 0.035, 2.0) - u * u / 0.0045) * (0.2 + 0.8 * br);
  // long folds running from the pillows toward the viewer
  float ang = atan(u, 0.80 - p.y);
  float fw = vnoise(p * 3.5 + 2.0);
  float folds = sin(ang * 15.0 + 2.4 * fw + 1.0);
  folds = mix(folds, 1.0 - 2.0 * abs(folds), 0.35);
  float foldAmt = 0.15 + 0.30 * smoothstep(0.5, 0.1, p.y);
  float bil = fbm3(p * vec2(4.0, 5.0) + 3.0);
  return body * 1.0 + chest * 0.30 + folds * foldAmt + bil * 0.65;
}

// ---------------------------------------------------------------- iridescence
vec3 iri(float h) {
  // lavender at the outer rim, peach, then pale yellow toward the core
  vec3 lav = vec3(0.86, 0.76, 1.0);
  vec3 pea = vec3(1.0, 0.76, 0.66);
  vec3 yel = vec3(1.0, 0.95, 0.66);
  return h < 0.5 ? mix(lav, pea, h * 2.0) : mix(pea, yel, h * 2.0 - 1.0);
}

// ---------------------------------------------------------------- sun coins
// One layer of pinhole images of the sun. Each coin drifts with the leaves,
// grows, brightens, dissolves and returns on its own slow clock.
void coinLayer(vec2 G, float t, float wt, float rust, float seed, float size,
               inout float core, inout float halo, inout float rim, inout float rimH) {
  vec2 id = floor(G);
  vec2 f = fract(G);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(float(i), float(j));
      vec2 cid = id + o;
      float h1 = hash12(cid + seed);
      float h2 = hash12(cid + seed + 17.3);
      float h3 = hash12(cid + seed + 41.9);
      vec2 c = o + 0.15 + vec2(h1, h2) * 0.7
             + 0.12 * min(uWind, 1.5) * vec2(sin(wt * (0.21 + 0.35 * h3) + h1 * TAU), cos(wt * (0.19 + 0.3 * h1) + h2 * TAU))
             // rustle: quick small shivers as the leaves above flutter
             + 0.07 * rust * vec2(sin(wt * (2.3 + 2.1 * h1) + h2 * 9.0) + 0.5 * sin(wt * (4.1 + 1.7 * h3) + h1 * 5.0),
                                  cos(wt * (2.7 + 1.9 * h2) + h3 * 7.0) + 0.5 * cos(wt * (3.7 + 2.3 * h1) + h2 * 4.0));
      float life = 0.5 + 0.5 * sin(t * (0.06 + 0.11 * h3) + h2 * TAU);
      // a leaf crossing the sun blinks a coin for a moment
      life *= 1.0 - 0.45 * rust * smoothstep(0.55, 1.0, sin(wt * (1.6 + 2.4 * h3) + h1 * TAU));
      life = smoothstep(0.12, 0.7, life);
      float r = mix(0.18, 0.42, h3) * (0.55 + 0.45 * life) * size;
      vec2 d = f - c;
      d.y *= mix(0.8, 1.25, 0.5 + 0.5 * sin(t * (0.05 + 0.07 * h1) + h3 * TAU)); // slow stretch
      float wob = (vnoise(d * 5.0 + cid * 3.1 + t * 0.12) - 0.5) * 0.35 * r;
      float dist = length(d) + wob;
      core = max(core, smoothstep(r, r * 0.45, dist) * life);
      float hl = smoothstep(r * 2.0, r * 0.6, dist) * life;
      halo = 1.0 - (1.0 - halo) * (1.0 - hl * 0.8);
      float rr = exp(-pow((dist - r * 1.08) / (0.24 * r + 0.01), 2.0)) * life;
      if (rr > rim) {
        rim = rr;
        rimH = clamp((r * 1.35 - dist) / (r * 0.7), 0.0, 1.0);
      }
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
  vec2 m = uMouse;
  vec2 parK = m * vec2(0.012, 0.007);

  // sun: direction drifts on its own, the cursor leans it
  float sunAng = -0.62 + m.x * 0.30 + 0.06 * sin(t * 0.047) + 0.03 * sin(t * 0.083 + 1.0);
  float sunInt = (1.0 + m.y * 0.22 + 0.07 * sin(t * 0.061 + 0.7) + 0.04 * sin(t * 0.137)) * uLight;
  float wt = uWindT;
  float g = gust(wt) * uWind;
  // rustle comes in waves with the gusts and grows fast with the wind
  float rust = uWind * uWind * (0.55 + 0.45 * smoothstep(-0.3, 0.8, gust(wt * 0.6 + 3.0)));
  float br = breath01(t);

  // ------------------------------------------------ brushwork field
  float flowA = 1.05 + (fbm3(p * 1.4 + 3.0) - 0.5) * 1.3;
  vec2 fd = vec2(cos(flowA), sin(flowA));
  vec2 fn = vec2(-fd.y, fd.x);
  vec2 sp = vec2(dot(p, fd), dot(p, fn));
  float strokeN = vnoise(vec2(sp.x * 16.0, sp.y * 95.0));
  float strokeJ = vnoise(vec2(sp.x * 7.0, sp.y * 38.0) + 11.0);
  float dab = vnoise(p * 34.0 + 5.0);
  float wobble = vnoise(vec2(sp.x * 12.0, sp.y * 40.0) + 3.0);
  vec2 bp = p + fn * (wobble - 0.5) * 0.005 + fd * (dab - 0.5) * 0.005;

  vec3 col;
  float recv;       // how much dappled sun this surface catches
  float sDepth;     // depth of the visible surface, for light parallax
  vec2  lightBend = vec2(0.0);
  float facing = 1.0;

  // ------------------------------------------------ wall
  vec2 pw = bp + parK * 0.7;
  vec3 wallC = mix(vec3(0.30, 0.31, 0.22), vec3(0.52, 0.53, 0.40), fbm(pw * vec2(3.0, 6.0)));
  wallC = mix(wallC, vec3(0.62, 0.56, 0.58), smoothstep(0.55, 0.85, fbm3(pw * 2.5 + 5.0)) * 0.3);
  wallC *= mix(0.6, 1.0, smoothstep(0.25, 0.85, pw.y));
  col = wallC;
  recv = 0.25;
  sDepth = 0.7;

  // floor in the lower corners
  vec2 pfl = bp + parK * -0.1;
  vec3 floorC = mix(vec3(0.14, 0.16, 0.11), vec3(0.30, 0.26, 0.18), fbm(vec2(pfl.x * 5.0, pfl.y * 20.0)));
  floorC = mix(floorC, vec3(0.32, 0.40, 0.24), smoothstep(0.6, 0.85, fbm3(pfl * 6.0)) * 0.4);
  float isFloor = smoothstep(0.34, 0.30, pfl.y + (fbm3(vec2(pfl.x * 4.0, 1.0)) - 0.5) * 0.02);
  col = mix(col, floorC, isFloor);
  recv = mix(recv, 0.5, isFloor);

  // ------------------------------------------------ three windows onto the garden
  vec2 pwin = bp + parK * 0.95;
  float wob = (fbm3(pwin * 14.0) - 0.5) * 0.007;
  float glowAll = 0.0;
  float inAny = 0.0;
  for (int w = 0; w < 3; w++) {
    vec2 wc = w == 0 ? vec2(CX, 0.885) : (w == 1 ? vec2(0.205, 0.84) : vec2(1.295, 0.84));
    vec2 wb = w == 0 ? vec2(0.256, 0.22) : vec2(0.13, 0.20);
    vec2 wq = pwin - wc;
    float dWin = sdBox(wq, wb) + wob;
    float inWin = smoothstep(0.004, -0.004, dWin);
    glowAll = max(glowAll, exp(-max(dWin, 0.0) * 9.0) * (1.0 - inWin));
    inAny = max(inAny, inWin);

    if (inWin > 0.0) {
      // the garden, deeper than the room, so it slides more
      vec2 gofs = w == 0 ? vec2(0.0) : (w == 1 ? vec2(3.1, 0.4) : vec2(-2.7, 0.3));
      vec2 pf = bp + parK * 1.9 + gofs;
      vec2 sw = vec2(sin(wt * 0.31 + pf.y * 4.0) * 0.004 * uWind + g * 0.006, cos(wt * 0.27 + pf.x * 5.0) * 0.003 * uWind)
               + 0.0022 * rust * vec2(sin(wt * 2.3 + pf.y * 31.0 + pf.x * 9.0), cos(wt * 2.9 + pf.x * 27.0));
      vec3 view = garden(pf + sw, t);
      // painted over in leaf dabs, each dab takes the colour under its centre
      for (int k = 0; k < 2; k++) {
        float fk = float(k);
        vec2 gp2 = pf * 58.0 + fk * vec2(0.5, 0.37);
        vec2 id = floor(gp2);
        vec2 ff = fract(gp2) - 0.5;
        float h = hash12(id + fk * 13.0);
        vec2 off = (vec2(hash12(id + 3.0), hash12(id + 7.0)) - 0.5) * 0.3;
        vec2 lq = rot(h * 3.1416 + 0.4 * sin(wt * 0.3 + h * 6.0) + 0.5 * rust * sin(wt * (2.0 + 2.5 * h) + h * 11.0)) * (ff - off);
        float e = length(lq / vec2(0.40, 0.19));
        float dm = smoothstep(1.0, 0.75, e) * step(0.3, hash12(id + 21.0 + fk));
        vec3 dc = garden((id + 0.5 + off - fk * vec2(0.5, 0.37)) / 58.0 + sw, t);
        view = mix(view, dc * (0.9 + 0.2 * h), dm * 0.9);
      }
      // the pink ledge outside and the potted plants on it
      vec2 po = bp + parK * 1.3;
      float ledgeTop = wc.y - wb.y + (w == 0 ? 0.057 : 0.050);
      float ledge = smoothstep(ledgeTop + 0.002, ledgeTop - 0.002, po.y + wob * 0.4);
      vec3 ledgeC = mix(vec3(0.78, 0.48, 0.52), vec3(0.95, 0.68, 0.66), smoothstep(ledgeTop - 0.04, ledgeTop, po.y));
      ledgeC = mix(ledgeC, vec3(0.55, 0.75, 0.40), smoothstep(0.55, 0.8, fbm3(po * 20.0)) * 0.35);
      view = mix(view, ledgeC, ledge);

      for (int k = 0; k < 4; k++) {
        float fk = float(k) + float(w) * 4.0;
        // where each pot stands and what grows in it:
        // 0 flowering bowl, 1 spider plant, 2 tall yellow flowers, 3 fern
        float px; int typ;
        if (w == 0) {
          px  = k == 0 ? 0.556 : (k == 1 ? 0.668 : (k == 2 ? 0.807 : 0.946));
          typ = k;
        } else if (w == 1) {
          px  = k == 0 ? 0.125 : (k == 1 ? 0.205 : (k == 2 ? 0.282 : -9.0));
          typ = k == 0 ? 3 : (k == 1 ? 2 : 1);
        } else {
          px  = k == 0 ? 1.212 : (k == 1 ? 1.298 : (k == 2 ? 1.378 : -9.0));
          typ = k == 0 ? 1 : (k == 1 ? 0 : 3);
        }
        vec2 q = po - vec2(px, ledgeTop);
        if (abs(q.x) > 0.13 || q.y < -0.01 || q.y > 0.15) continue;
        float pwd  = typ == 0 ? 0.046 : (typ == 1 ? 0.017 : (typ == 2 ? 0.024 : 0.022));
        float pht  = typ == 0 ? 0.026 : (typ == 1 ? 0.026 : (typ == 2 ? 0.040 : 0.030));
        float lenB = typ == 0 ? 0.060 : (typ == 1 ? 0.055 : (typ == 2 ? 0.070 : 0.068));
        float thin = typ == 1 ? 0.07 : (typ == 3 ? 0.11 : 0.20);
        float flower = (typ == 0 || typ == 2) ? 1.0 : 0.0;
        // pot
        float taper = pwd * (0.75 + 0.25 * clamp(q.y / pht, 0.0, 1.0));
        if (typ == 0) taper = pwd * (0.55 + 0.45 * sqrt(clamp(q.y / pht, 0.0, 1.0)));
        float potM = smoothstep(0.002, -0.002, abs(q.x) - taper + (vnoise(q * 90.0) - 0.5) * 0.003)
                   * smoothstep(-0.001, 0.002, q.y) * smoothstep(pht + 0.002, pht - 0.002, q.y);
        vec3 potA = typ == 0 ? vec3(0.32, 0.28, 0.30) : (typ == 2 ? vec3(0.46, 0.40, 0.40) : vec3(0.60, 0.40, 0.34));
        vec3 potC = mix(potA * 0.75, potA * 1.35, smoothstep(-pwd, pwd * 0.6, -q.x + 0.004));
        view = mix(view, potC, potM);
        // leaves and flowers, loose painted dabs
        float leafAll = 0.0;
        vec3 leafC = vec3(0.0);
        for (int j = 0; j < 12; j++) {
          float fj = float(j);
          float h1 = hash12(vec2(fk * 7.1, fj * 3.3));
          float h2 = hash12(vec2(fk * 2.7 + 5.0, fj * 1.9));
          float a = mix(-1.35, 1.35, (fj + h1 * 0.8) / 12.0);
          float len = lenB * (0.55 + 0.6 * h2);
          a += 0.03 * uWind * sin(wt * 0.4 + fj * 1.7 + fk) * (0.5 + h1) + g * 0.01
             + 0.06 * rust * sin(wt * (2.6 + 1.8 * h2) + fj * 2.3 + fk) * (0.4 + h1);
          vec2 dir = vec2(sin(a), cos(a));
          vec2 lq = rot(a) * (q - vec2(0.0, pht) - dir * len * 0.55);
          lq.x += (typ == 1 ? 1.0 : 0.3) * lq.y * lq.y * 8.0 * sign(a); // arching
          float e = length(lq / vec2(len * thin, len * 0.55));
          float lm = smoothstep(1.0, 0.82, e + (vnoise(lq * 160.0) - 0.5) * 0.15);
          vec3 lc = mix(vec3(0.16, 0.38, 0.22), vec3(0.46, 0.72, 0.30), h1);
          lc = mix(lc, vec3(0.78, 0.90, 0.42), smoothstep(0.2, -0.6, lq.x / (len * thin)) * 0.5);
          leafC = mix(leafC, lc, lm);
          leafAll = max(leafAll, lm);
          if (flower > 0.5) {
            vec2 fc = vec2(0.0, pht) + dir * len * (0.85 + 0.2 * h1);
            float fr = 0.0085 + 0.006 * h2;
            float fm = smoothstep(fr, fr * 0.5, length(q - fc) + (vnoise(q * 300.0 + fj) - 0.5) * 0.004);
            vec3 flc = mix(vec3(0.96, 0.78, 0.22), vec3(1.0, 0.95, 0.55), h2);
            leafC = mix(leafC, flc, fm);
            leafAll = max(leafAll, fm);
          }
        }
        view = mix(view, leafC, leafAll);
      }
      col = mix(col, view, inWin);
      recv = mix(recv, 0.0, inWin);
      sDepth = mix(sDepth, 1.9, inWin);
    }

    // frame and the central mullion
    float outer = sdBox(wq, wb + vec2(0.020, 0.020)) + wob;
    float frameO = smoothstep(0.003, -0.003, outer) * (1.0 - inWin);
    float mull = inWin * smoothstep(0.015, 0.011, abs(wq.x + wob * 0.6));
    float frameM = max(frameO, mull);
    vec3 frameC = mix(vec3(0.40, 0.34, 0.38), vec3(0.62, 0.54, 0.56), 0.5 + 0.5 * vnoise(pwin * vec2(20.0, 160.0)));
    // the inner edges of the frame catch the light
    float edgeLit = smoothstep(0.006, 0.0, abs(abs(wq.x) - wb.x - 0.004)) + mull * smoothstep(0.004, 0.012, abs(wq.x));
    frameC = mix(frameC, vec3(0.94, 0.92, 0.78), clamp(edgeLit, 0.0, 1.0) * 0.6);
    col = mix(col, frameC, frameM);
    recv = mix(recv, 0.10, frameM);
    sDepth = mix(sDepth, 0.95, frameM);
  }

  // green light spilling from the windows onto the wall
  col = screen(col, vec3(0.80, 0.95, 0.60) * glowAll * 0.18 * (1.0 - inAny));

  // ------------------------------------------------ sheers, drawn back between the windows
  vec2 pc = bp + parK * 0.8;
  float hang = clamp(1.1 - pc.y, 0.0, 1.0);
  float sway = (sin(wt * 0.29 + pc.y * 2.1) * 0.6 + sin(wt * 0.47 + 1.7) * 0.4) * 0.0030 * hang * uWind
             + (fbm3(vec2(pc.y * 3.0, wt * 0.05)) - 0.5) * 0.004 * hang * uWind + g * 0.0015 * hang;
  float xs = pc.x + sway * (pc.x < CX ? 1.0 : 0.8);
  float ew = 0.010 * sin(pc.y * 7.0) + 0.006 * sin(pc.y * 13.0 + 2.0);
  float panel = smoothstep(0.102, 0.090, xs + ew)
              + smoothstep(0.322, 0.334, xs - ew) * smoothstep(0.508, 0.496, xs + ew)
              + smoothstep(0.994, 1.006, xs - ew) * smoothstep(1.178, 1.166, xs + ew)
              + smoothstep(1.398, 1.410, xs - ew);
  panel = clamp(panel, 0.0, 1.0) * smoothstep(0.30, 0.34, pc.y);
  float st1 = vnoise(vec2(xs * 140.0, pc.y * 1.6));
  float st2 = vnoise(vec2(xs * 38.0 + 3.0, pc.y * 0.7));
  float cfold = 0.6 * vnoise(vec2(xs * 30.0, pc.y * 0.6)) + 0.4 * (0.5 + 0.5 * sin(xs * 42.0 + st2 * 8.0));
  vec3 sheer = mix(vec3(0.40, 0.48, 0.36), vec3(0.86, 0.92, 0.74), cfold * 0.65 + st1 * 0.35);
  sheer = mix(sheer, vec3(0.74, 0.70, 0.78), smoothstep(0.6, 0.9, vnoise(vec2(xs * 9.0, pc.y * 0.5) + 8.0)) * 0.3); // a little mauve
  sheer *= 1.0 - 0.28 * smoothstep(0.80, 0.95, st1);                  // dark threads
  sheer *= mix(0.60, 1.0, smoothstep(0.25, 0.85, pc.y));              // dimmer toward the floor
  sheer = screen(sheer, vec3(0.90, 1.0, 0.70) * smoothstep(0.86, 0.98, st1) * smoothstep(0.45, 0.95, pc.y) * 0.4); // lit threads
  float cAlpha = (0.55 + 0.30 * cfold) * panel;
  col = mix(col, screen(sheer, col * 0.35), cAlpha);                 // the garden glows through
  recv = mix(recv, 0.16, cAlpha);
  sDepth = mix(sDepth, 0.8, cAlpha);

  // ------------------------------------------------ headboard under the window
  vec2 phb = bp + parK * 0.55;
  float hbM = smoothstep(0.004, -0.004, sdBox(phb - vec2(CX, 0.626), vec2(0.285, 0.044)) + wob * 0.5);
  vec3 hbC = mix(vec3(0.30, 0.28, 0.18), vec3(0.50, 0.46, 0.30), fbm(vec2(phb.x * 40.0, phb.y * 4.0)));
  hbC = mix(hbC, vec3(0.42, 0.50, 0.30), smoothstep(0.5, 0.8, fbm3(phb * 8.0)) * 0.4);
  hbC *= 1.0 - 0.35 * smoothstep(0.012, 0.0, abs(phb.y - 0.668)); // top lip in shadow
  col = mix(col, hbC, hbM);
  recv = mix(recv, 0.10, hbM);
  sDepth = mix(sDepth, 0.55, hbM);

  // ------------------------------------------------ the bed, slate sheet and mattress sides
  vec2 pb = bp + parK * mix(0.45, -0.4, smoothstep(0.6, 0.0, bp.y));
  float ub = pb.x - CX;
  float bedTop = 0.606;
  float bedHalf = 0.355 + max(0.0, bedTop - pb.y) * 0.52;
  float sideW = 0.022 + max(0.0, bedTop - pb.y) * 0.06;
  float bedTopM = smoothstep(0.004, -0.004, abs(ub) - bedHalf) * smoothstep(0.004, -0.004, pb.y - bedTop + 0.012 * smoothstep(bedHalf - 0.04, bedHalf, abs(ub)));
  float bedSideM = smoothstep(0.004, -0.004, abs(ub) - bedHalf - sideW) * smoothstep(0.004, -0.004, pb.y - bedTop + 0.015) * (1.0 - bedTopM);
  vec3 sheetC = mix(vec3(0.36, 0.36, 0.56), vec3(0.58, 0.56, 0.76), smoothstep(0.0, 0.5, fbm(pb * vec2(6.0, 10.0))));
  sheetC = mix(sheetC, vec3(0.30, 0.42, 0.52), smoothstep(0.6, 0.85, fbm3(pb * 4.0 + 2.0)) * 0.35);
  vec3 sideC = mix(vec3(0.18, 0.20, 0.32), vec3(0.30, 0.32, 0.46), vnoise(pb * vec2(30.0, 6.0)));
  col = mix(col, sideC, bedSideM);
  col = mix(col, sheetC, bedTopM);
  recv = mix(recv, 0.75, bedTopM);
  recv = mix(recv, 0.2, bedSideM);
  sDepth = mix(sDepth, 0.2, max(bedTopM, bedSideM));

  // ------------------------------------------------ pillow
  vec2 pp = bp + parK * 0.4;
  vec2 q1 = (pp - vec2(CX, 0.547)) / vec2(0.195, 0.062);
  float e1 = pow(abs(q1.x), 3.0) + pow(abs(q1.y), 2.2) + (fbm3(pp * 18.0) - 0.5) * 0.12;
  float pilM = smoothstep(1.03, 0.97, e1);
  float dome = sqrt(max(0.0, 1.0 - e1));
  vec3 pilC = mix(vec3(0.66, 0.62, 0.84), vec3(0.96, 0.94, 0.97), smoothstep(0.0, 0.75, dome + q1.y * 0.3));
  pilC = mix(pilC, vec3(0.98, 0.90, 0.92), smoothstep(0.45, 0.8, fbm3(pp * 7.0)) * 0.3);
  col *= 1.0 - 0.25 * smoothstep(1.25, 1.0, e1) * (1.0 - pilM); // pillow shadow on the sheet
  col = mix(col, pilC, pilM);
  recv = mix(recv, 0.8, pilM);
  sDepth = mix(sDepth, 0.4, pilM);

  // ------------------------------------------------ the sleeper
  vec2 phd = bp + parK * 0.36;
  vec2 hc = vec2(CX + 0.004, 0.558 + 0.0007 * br);
  float tilt = -0.18;
  // dark straight hair: a rounded crown, then two smooth curtains falling
  // down past the cheeks and tucking under the duvet
  vec2 hq = rot(tilt) * (phd - hc) / 1.12;
  float crownD = length((hq - vec2(0.0, 0.010)) / vec2(0.050, 0.046));
  float crownM = smoothstep(1.03, 0.97, crownD);
  float hw = 0.050 + 0.007 * smoothstep(0.01, -0.06, hq.y);           // falls a touch wider
  float ends = -0.066 + 0.005 * (vnoise(vec2(hq.x * 70.0, 3.0)) - 0.5);
  float sidesM = smoothstep(hw + 0.002, hw - 0.002, abs(hq.x))
               * smoothstep(ends - 0.003, ends + 0.003, hq.y) * step(hq.y, 0.012);
  float hairM = max(crownM, sidesM);
  // soft shadow the hair lays on the pillow
  float shadowM = max(smoothstep(1.35, 1.0, crownD),
                      smoothstep(hw + 0.014, hw, abs(hq.x)) * smoothstep(ends - 0.012, ends, hq.y) * step(hq.y, 0.012));
  col *= 1.0 - 0.20 * shadowM * pilM;
  // strands run straight down
  float strand = vnoise(vec2(hq.x * 170.0, hq.y * 9.0));
  vec3 hairC = mix(vec3(0.11, 0.09, 0.10), vec3(0.24, 0.20, 0.22), strand);
  float sheen = smoothstep(0.55, 0.75, crownD) * smoothstep(0.95, 0.8, crownD) * step(0.012, hq.y)
              + smoothstep(0.012, 0.0, abs(abs(hq.x) - hw * 0.72)) * step(hq.y, 0.012) * 0.6;
  hairC = mix(hairC, vec3(0.48, 0.44, 0.54), clamp(sheen, 0.0, 1.0) * 0.5 * (0.6 + 0.4 * strand)); // lavender sheen
  col = mix(col, hairC, hairM);

  // face, seen from the foot of the bed, a little turned
  vec2 fq = rot(tilt) * (phd - hc) / 1.28;
  vec2 frr = vec2(0.033, 0.040);
  vec2 fqs = fq;
  fqs.x /= 1.0 - 0.22 * smoothstep(0.0, -1.0, fq.y / frr.y); // narrower toward the chin
  float fe = length(fqs / frr) + (vnoise(fq * 140.0) - 0.5) * 0.05;
  float hairline = smoothstep(0.003, -0.003, fq.y - 0.020 - 0.008 * sin(fq.x * 70.0 + 1.0) + fq.x * 0.35);
  float faceM = smoothstep(1.02, 0.95, fe) * hairline;
  vec3 skin = vec3(0.98, 0.78, 0.68);
  vec3 skinSh = vec3(0.82, 0.50, 0.52);
  float fShade = smoothstep(-0.9, 0.7, -fq.x / frr.x * 0.7 + fq.y / frr.y * 0.5);
  vec3 faceC = mix(skinSh, skin, fShade);
  faceC = mix(faceC, vec3(0.99, 0.84, 0.72), smoothstep(0.0, 0.02, fq.y) * 0.4);
  faceC = mix(faceC, vec3(0.92, 0.44, 0.44), exp(-dot(fq - vec2(-0.016, -0.010), fq - vec2(-0.016, -0.010)) / 0.00014) * 0.5);
  faceC = mix(faceC, vec3(0.92, 0.46, 0.46), exp(-dot(fq - vec2(0.017, -0.011), fq - vec2(0.017, -0.011)) / 0.00011) * 0.42);
  faceC = mix(faceC, vec3(0.70, 0.52, 0.66), smoothstep(0.75, 1.0, fe) * 0.35); // cool rim
  // closed eyes
  vec2 e1q = fq - vec2(-0.012, 0.004);
  float lash = smoothstep(0.0022, 0.0008, abs(e1q.y + 22.0 * e1q.x * e1q.x - 0.0015)) * smoothstep(0.009, 0.006, abs(e1q.x));
  vec2 e2q = fq - vec2(0.013, 0.004);
  lash = max(lash, smoothstep(0.0022, 0.0008, abs(e2q.y + 22.0 * e2q.x * e2q.x - 0.0015)) * smoothstep(0.009, 0.006, abs(e2q.x)));
  faceC = mix(faceC, vec3(0.34, 0.20, 0.22), lash * 0.85);
  // nose and mouth, barely there
  float nose = exp(-pow((fq.x - 0.003) / 0.003, 2.0) - pow((fq.y + 0.008) / 0.006, 2.0));
  faceC = mix(faceC, skinSh, nose * 0.35);
  float lips = exp(-pow((fq.x - 0.001) / 0.006, 2.0) - pow((fq.y + 0.023) / 0.003, 2.0));
  faceC = mix(faceC, vec3(0.82, 0.38, 0.42), lips * 0.6);
  col = mix(col, faceC, faceM);
  float headM = max(hairM, faceM);
  recv = mix(recv, mix(0.45, 0.9, faceM), headM);
  sDepth = mix(sDepth, 0.36, headM);

  // ------------------------------------------------ the duvet
  float dDepth = mix(0.35, -0.6, smoothstep(0.52, -0.05, bp.y));
  vec2 pd = bp + parK * dDepth;
  float u = pd.x - CX;
  float topY = 0.512
             + 0.008 * sin(u * 19.0 + 1.0)
             + 0.008 * (fbm3(vec2(u * 6.0, 1.0)) - 0.5)
             + 0.024 * smoothstep(0.06, 0.24, abs(u))
             - 0.006 * exp(-u * u / 0.002)
             + 0.0020 * br * exp(-u * u / 0.015);
  float halfW = 0.29 + max(0.0, 0.53 - pd.y) * 0.60 + 0.012 * sin(pd.y * 13.0 + 2.0) + 0.012 * (fbm3(vec2(pd.y * 5.0, 4.0)) - 0.5);
  float cornerR = smoothstep(0.0, 0.05, halfW - abs(u));
  float duvM = smoothstep(0.004, -0.004, pd.y - topY + 0.02 * (1.0 - cornerR)) * smoothstep(0.006, -0.006, abs(u) - halfW);

  float ee = 0.004;
  float h0 = duvetH(pd, br);
  float hx = duvetH(pd + vec2(ee, 0.0), br);
  float hy = duvetH(pd + vec2(0.0, ee), br);
  vec3 nrm = normalize(vec3(-(hx - h0) / ee * 0.026, -(hy - h0) / ee * 0.026, 1.0));
  vec3 Ld = normalize(vec3(sin(sunAng) * 0.8, 0.7, 0.6));
  float diff = dot(nrm, Ld);
  float hueN = fbm3(pd * vec2(2.4, 3.2) + 4.0);
  vec3 pink = vec3(0.95, 0.60, 0.78);
  vec3 lav  = vec3(0.74, 0.60, 0.88);
  vec3 dBase = mix(pink, lav, smoothstep(0.32, 0.72, hueN + 0.5 * nrm.x));
  dBase = mix(dBase, vec3(1.0, 0.74, 0.80), smoothstep(0.6, 0.85, fbm3(pd * 3.0 + 8.0)) * 0.35);
  vec3 dSh = vec3(0.48, 0.36, 0.64);
  vec3 dHi = vec3(1.0, 0.82, 0.90);
  vec3 dC = mix(dSh, dBase, smoothstep(0.05, 0.62, diff));
  dC = mix(dC, dHi, smoothstep(0.82, 1.0, diff) * 0.5);
  // where it drapes past the mattress it turns away from the light
  dC *= 1.0 - 0.18 * smoothstep(halfW - 0.10, halfW, abs(u)) * smoothstep(0.45, 0.25, pd.y);
  // soft shadows the duvet throws onto the pillow and sheet
  float above = pd.y - topY;
  col *= 1.0 - 0.18 * smoothstep(0.018, 0.0, above) * step(0.0, above) * max(pilM, bedTopM);
  float outside = abs(u) - halfW;
  col *= 1.0 - 0.25 * smoothstep(0.04, 0.0, outside) * step(0.0, outside) * step(pd.y, topY);
  col = mix(col, dC, duvM);
  recv = mix(recv, 1.0, duvM);
  sDepth = mix(sDepth, dDepth, duvM);
  lightBend = mix(lightBend, nrm.xy * 0.10, duvM);
  facing = mix(facing, 0.55 + 0.45 * smoothstep(-0.1, 0.8, diff), duvM);

  // ------------------------------------------------ dappled sunlight
  // Coins live on the bed plane, so they grow toward us in perspective.
  // Deeper surfaces see them shifted, folds bend them.
  vec2 lp = p + parK * sDepth + lightBend * 0.02;
  float yl = min(lp.y, 0.62);
  float Z = 1.0 / (0.80 - yl) + max(0.0, lp.y - 0.62) * 4.0;
  float X = (lp.x - CX) * Z;
  vec2 P = vec2(X, Z) + lightBend;
  P.x += m.x * 0.18 + 0.10 * sin(t * 0.043) - 0.05 * Z * sin(sunAng + 0.30);
  // the leaves move, so the whole field sways
  vec2 warp = vec2(fbm3(P * vec2(1.3, 0.8) + vec2(wt * 0.05, 0.0)) - 0.5, fbm3(P * vec2(1.3, 0.8) + vec2(7.0, -wt * 0.04)) - 0.5);
  vec2 Pw = P + warp * vec2(0.10, 0.18) + vec2(g * 0.03, g * 0.015)
          + 0.012 * rust * vec2(vnoise(P * 3.0 + vec2(wt * 1.3, 0.0)) - 0.5, vnoise(P * 3.0 + vec2(5.0, -wt * 1.1)) - 0.5);
  float gap = smoothstep(0.36, 0.62, fbm3(Pw * vec2(2.0, 1.1) + vec2(wt * 0.022, -wt * 0.017) + 2.0 * warp));
  // One patch of sun, the light from the left window thrown across the bed:
  // a soft band slanting from the pillow, past the face, down to the right
  // foreground, widening toward us. Coins only live inside it; the rest of
  // the room is in cool shade. The cursor swings the band, its edges are
  // leafy and wander with the wind.
  vec2 sA = vec2(0.60 + m.x * 0.08 + 0.015 * sin(t * 0.047), 0.60);
  vec2 sB = vec2(1.00 + m.x * 0.22 + 0.03 * sin(t * 0.037 + 1.0), -0.05);
  vec2 sAB = sB - sA;
  float sLen = length(sAB);
  vec2 sDir = sAB / sLen;
  vec2 sN = vec2(-sDir.y, sDir.x);
  float along = clamp(dot(lp - sA, sDir) / sLen, -0.2, 1.2);
  float across = dot(lp - sA, sN);
  float bandHalf = mix(0.07, 0.25, clamp(along, 0.0, 1.0));
  float leafEdge = (fbm3(lp * vec2(7.0, 5.0) + vec2(wt * 0.04, -wt * 0.03)) - 0.5) * (0.06 + 0.06 * along);
  float stream = smoothstep(bandHalf + 0.035, bandHalf - 0.035, abs(across + leafEdge))
               * smoothstep(-0.06, 0.04, along);
  float dens = gap * stream;

  float core = 0.0, halo = 0.0, rim = 0.0, rimH = 0.0;
  coinLayer(Pw * vec2(9.0, 4.6), t, wt, rust, 0.0, 0.55 + 0.6 * dens, core, halo, rim, rimH);
  coinLayer(Pw * vec2(16.0, 8.2) + 5.3, t * 1.1, wt * 1.1, rust, 9.0, 0.45 + 0.55 * dens, core, halo, rim, rimH);
  float glim = 0.85 + (0.22 + 0.18 * rust) * vnoise(Pw * vec2(30.0, 15.0) + vec2(wt * 1.4, -wt * 1.1));
  float amt = recv * sunInt * facing * smoothstep(0.08, 0.40, dens) * glim;

  // the whole patch is a little warmer and brighter, even between the coins
  col *= 1.0 + vec3(0.14, 0.10, 0.03) * stream * recv * sunInt;
  // warm halo first, then the cream core, then the fringe
  col = mix(col, col * vec3(1.20, 1.05, 0.78) + vec3(0.14, 0.09, 0.0), halo * amt * 0.75);
  col = screen(col, vec3(1.0, 0.96, 0.74) * core * amt);
  col = screen(col, iri(rimH + 0.08 * sin(t * 0.05 + p.x * 3.0)) * rim * amt * 0.35 * (1.0 - core));
  // everything outside the patch sits in cool lavender shade
  col *= mix(vec3(0.90, 0.88, 0.97), vec3(1.0), clamp(stream + (1.0 - recv) * 0.6, 0.0, 1.0));

  // warm air in the shaft over the bed
  float haze = stream * smoothstep(0.65, 0.2, p.y) * (0.5 + 0.5 * fbm3(p * 3.0 + vec2(t * 0.01, 0.0)));
  col = screen(col, vec3(1.0, 0.90, 0.72) * haze * 0.05 * sunInt);

  // ------------------------------------------------ paint and paper
  col *= 1.0 + (strokeJ - 0.5) * 0.07;
  col += vec3(0.02, 0.0, -0.015) * (strokeN - 0.5);
  col *= 1.0 + (strokeN - 0.5) * 0.05; // impasto ridges
  vec2 gp = p * uRes.y / max(uDetail, 0.5);
  float grain = hash12(floor(gp * 0.9)) - 0.5;
  float fibre = vnoise(rot(0.6) * p * vec2(420.0, 60.0)) - 0.5;
  float tooth = vnoise(p * 260.0) - 0.5;
  col *= 1.0 + grain * 0.045 + fibre * 0.03 + tooth * 0.035;
  float vig = smoothstep(1.3, 0.35, length((uv - 0.5) * vec2(1.1, 1.0)));
  col *= mix(vec3(0.80, 0.78, 0.84), vec3(1.0), vig);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
