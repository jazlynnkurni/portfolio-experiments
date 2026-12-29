// Three stages, all in "cloth units" (one unit is one pixel of the reference
// photo, y down):
//   1. geometry: woven cloth and ribbons of thread write colour, normal,
//      thread direction and height
//   2. light: a raking light from the upper right, with real cast shadows and
//      occlusion read back from the height
//   3. present: average of many jittered passes, so edges and shadows are soft

export const MAX_POINTS = 64;
export const MAX_BLOTS = 48;

const NOISE = /* glsl */ `
float hash1(float n) { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }
float hash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x),
             mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}
`;

// Joints: 0 is sewn down for good. Bending eases in with distance from the
// pivot, so the cloth gives at the seam instead of turning like a cutout.
export const MAX_JOINTS = 4;
const JOINTS = /* glsl */ `
uniform vec4 uJoint[${MAX_JOINTS}]; // pivot xy, softness, angle
uniform int uParent[${MAX_JOINTS}];
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float bendAt(int j, vec2 p) {
  return uJoint[j].w * smoothstep(0.0, uJoint[j].z, length(p - uJoint[j].xy));
}
`;

const OUT = /* glsl */ `
layout(location = 0) out vec4 oColor;  // sqrt albedo, gloss
layout(location = 1) out vec4 oShape;  // normal xy, thread angle, height
uniform int uTimes; // write the second it is sewn in place of the shape: 1 all, 2 only covering stitches
// layer decides only what covers what; h stays true for light and shadow
void emit(vec3 albedo, float gloss, vec3 n, float angle, float h, float layer) {
  oColor = vec4(sqrt(clamp(albedo, 0.0, 1.0)), gloss);
  oShape = vec4(n.xy, angle, h);
  gl_FragDepth = clamp(1.0 - (h + layer * 12.0 + 20.0) / 100.0, 0.0, 1.0);
}
`;

export const CLOTH_VERT = /* glsl */ `#version 300 es
in vec2 aPos;
uniform vec4 uBox;   // x0 y0 x1 y1
uniform vec4 uView;  // centre, half size
uniform vec2 uJitter;
out vec2 vP0;
void main() {
  vP0 = mix(uBox.xy, uBox.zw, aPos);
  vec2 c = (vP0 - uView.xy) / uView.zw;
  gl_Position = vec4(c.x + uJitter.x, -c.y + uJitter.y, 0.0, 1.0);
}`;

export const CLOTH_FRAG = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
in vec2 vP0;
vec2 vP; // where this point of the cloth sits when she stands still
uniform int uKind;        // 0 linen, 1 tweed, 2 fine blue weave, 3 maroon and gold, 4 printed, 5 sheer, 6 bleached
uniform vec3 uTint;       // of the linen
uniform float uHole;      // how dark its pinholes are
uniform vec4 uThread;     // linen warp width, weft width, slant, age stains
uniform float uLoose;     // how far linen threads wander, 1 for hand woven
uniform float uTaper;    // how much a linen float narrows at its ends, 1 for none
uniform int uBlots;       // the print, painted in order
uniform vec4 uBlotAt[${MAX_BLOTS}];    // centre, radii
uniform vec4 uBlotColor[${MAX_BLOTS}]; // rgb, angle
uniform int uCount;       // outline points, 0 for endless cloth
uniform vec2 uPts[${MAX_POINTS}];
uniform mat2 uWeave;      // cloth units to thread space
uniform vec2 uPitch;
uniform vec2 uPhase;
uniform float uZ;
uniform float uSeed;
uniform int uPart;
uniform float uLayer;
uniform bool uWarpOnly;   // strung, not yet woven
uniform vec4 uSpan;       // first and last thread each way: u0 v0 u1 v1
uniform vec4 uWoven;      // warp from, to, weft from, to, in seconds
${NOISE}
${JOINTS}
${OUT}

float outline(vec2 p) {
  if (uCount == 0) return -1e3;
  float d = 1e9, s = 1.0;
  for (int i = 0, j = uCount - 1; i < uCount; j = i, i++) {
    vec2 e = uPts[j] - uPts[i], w = p - uPts[i];
    vec2 b = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    d = min(d, dot(b, b));
    bvec3 c = bvec3(p.y >= uPts[i].y, p.y < uPts[j].y, e.x * w.y > e.y * w.x);
    if (all(c) || all(not(c))) s = -s;
  }
  return s * sqrt(d);
}

// how far a cut thread pokes past the cut edge
float fray(float id) {
  float r = hash1(id + uSeed * 9.0);
  if (uKind == 3) return r * 1.5 - 0.5 + step(0.94, r) * 1.6;
  if (uKind == 4 || uKind == 6) return r * 1.0 - 0.2 + step(0.95, r) * 1.5;
  if (uKind == 5) return r * r * 9.0 - 1.0;
  return uKind == 2 ? r * 1.0 + step(0.93, r) * 2.0 : r * 2.2 - 0.6 + step(0.9, r) * 2.4;
}

vec3 print_(vec2 p) {
  p += (vec2(noise(p * 0.22), noise(p * 0.22 + 19.0)) - 0.5) * 7.0;
  vec3 c = uBlotColor[0].rgb;
  for (int i = 1; i < uBlots; i++) {
    vec2 q = turn(-uBlotColor[i].w) * (p - uBlotAt[i].xy) / uBlotAt[i].zw;
    c = mix(c, uBlotColor[i].rgb, 1.0 - smoothstep(0.70, 1.20, length(q)));
  }
  return c;
}

// maroon and gold filaments spun together, so the colour breaks up inside each thread
vec3 spun(vec3 red, vec3 gold, float lean) {
  float g = noise(vP * 0.62 + uSeed) * 0.6 + noise(vP * 1.5 + 30.0) * 0.4;
  vec3 c = mix(red, gold, smoothstep(0.50 - lean, 0.72 - lean, g));
  c = mix(c, vec3(0.56, 0.27, 0.17), 0.75 * smoothstep(0.70, 0.86, noise(vP * 0.85 + 80.0 + uSeed)));
  return c * vec3(0.86, 0.72, 0.80) * (0.50 + 0.80 * noise(vP * 0.48 + 55.0));
}

vec3 warpColor(float i, float v) {
  float r = hash1(i * 1.7 + uSeed);
  if (uKind == 0) return mix(vec3(0.41, 0.420, 0.411), vec3(0.50, 0.512, 0.502), r);
  if (uKind == 1) {
    vec3 c = mix(vec3(0.40, 0.41, 0.36), vec3(0.66, 0.67, 0.61), r);
    c = mix(c, vec3(0.21, 0.155, 0.08), 0.75 * smoothstep(0.70, 0.86, noise(vec2(i * 5.3 + uSeed, v * 0.22))));
    return mix(c, vec3(0.16, 0.22, 0.225), 0.8 * smoothstep(0.72, 0.86, noise(vec2(i * 3.7 + 60.0 + uSeed, v * 0.25))));
  }
  if (uKind == 3) {
    return spun(mix(vec3(0.22, 0.016, 0.014), vec3(0.36, 0.045, 0.036), r), vec3(0.42, 0.18, 0.045), -0.06);
  }
  if (uKind == 4) return print_(vP) * (0.80 + 0.28 * r);
  if (uKind == 6) return vec3(1.62, 1.56, 1.42) * (0.90 + 0.14 * r);
  if (uKind == 5) return mix(vec3(0.010, 0.010, 0.011), vec3(0.035, 0.034, 0.035), r);
  return mix(vec3(0.044, 0.063, 0.150), vec3(0.088, 0.118, 0.232), r);
}

vec3 weftColor(float j, float u) {
  float r = hash1(j * 2.3 + 40.0 + uSeed);
  if (uKind == 0) return mix(vec3(0.335, 0.340, 0.330), vec3(0.405, 0.412, 0.401), r);
  if (uKind == 1) {
    float k = mod(j, 4.0);
    if (k < 1.5) return mix(vec3(0.018, 0.027, 0.026), vec3(0.036, 0.058, 0.056), r);
    vec3 c = mix(vec3(0.17, 0.172, 0.145), vec3(0.32, 0.32, 0.27), r);
    return mix(c, vec3(0.17, 0.115, 0.055), 0.85 * smoothstep(0.56, 0.80, noise(vec2(u * 0.24, j * 5.9 + uSeed))));
  }
  if (uKind == 3) {
    return spun(mix(vec3(0.19, 0.014, 0.011), vec3(0.28, 0.034, 0.024), r), mix(vec3(0.33, 0.135, 0.024), vec3(0.45, 0.21, 0.05), r), 0.03);
  }
  if (uKind == 4) return print_(vP) * (0.54 + 0.22 * r);
  if (uKind == 6) return vec3(1.42, 1.36, 1.22) * (0.90 + 0.14 * r);
  if (uKind == 5) return mix(vec3(0.010, 0.010, 0.011), vec3(0.030, 0.029, 0.030), r);
  return mix(vec3(0.014, 0.020, 0.056), vec3(0.024, 0.034, 0.088), r);
}

void main() {
  vP = vP0;
  float bent = 0.0;
  if (uPart > 0) {
    int up = uParent[uPart];
    if (up > 0) {
      float a = bendAt(up, vP);
      vP = uJoint[up].xy + turn(-a) * (vP - uJoint[up].xy);
      bent += a;
    }
    float a = bendAt(uPart, vP);
    vP = uJoint[uPart].xy + turn(-a) * (vP - uJoint[uPart].xy);
    bent += a;
  }
  float edge = outline(vP);
  if (edge > (uKind == 5 ? 9.0 : 6.0)) discard;

  float loose = uKind == 0 ? uLoose : (uKind == 1 ? 0.45 : (uKind == 3 ? 0.85 : 0.22));
  vec2 w = uWeave * vP;
  w += (vec2(noise(vP * 0.018 + uSeed), noise(vP * 0.018 + 31.0 + uSeed)) - 0.5) * 7.0 * loose;
  w += (vec2(noise(vP * 0.075 + 11.0), noise(vP * 0.075 + 57.0)) - 0.5) * 2.2 * loose;
  float u = w.x / uPitch.x + uPhase.x, v = w.y / uPitch.y + uPhase.y;
  mat2 back = inverse(uWeave);

  float R = 0.5 * min(uPitch.x, uPitch.y);
  float amp = R * (uKind == 0 ? 0.42 : 0.50);
  float fat = uKind == 0 ? uThread.y : 0.98; // linen weft swells until neighbours touch

  if (uKind == 3) fat = 0.86;
  if (uKind == 5) fat = 0.29;

  float best = -1e6;
  vec3 col = vec3(0.0), n = vec3(0.0, 0.0, 1.0);
  float angle = 0.0;
  float warpAngle = atan(back[1].y, back[1].x), weftAngle = atan(back[0].y, back[0].x);

  // warp, running top to bottom, the bright leaf shaped floats
  for (int a = -1; a <= 1; a++) {
    float i = floor(u) + float(a);
    float c = i + 0.5 + (hash1(i + uSeed) - 0.5) * 0.26 * loose;
    float dx = (u - c) * uPitch.x;
    float wave = uWarpOnly ? 0.9 : cos(3.14159 * (v - 0.5)) * (mod(i, 2.0) < 0.5 ? 1.0 : -1.0);
    float slub = 0.66 + 0.62 * noise(vec2(i * 7.3 + uSeed, v * 0.55));
    float r = R * (uKind == 0 ? uThread.x : (uKind == 5 ? 0.27 : (uKind == 3 ? 0.92 : 0.88))) * mix(1.0, slub * (0.74 + 0.5 * hash1(i * 3.1 + 5.0)), loose);
    r *= mix(uKind == 0 ? uTaper : (uKind == 5 ? 1.0 : 0.36), 1.0, smoothstep(-0.7, 0.8, wave));
    dx -= (uKind == 0 ? uThread.z : 0.40) * (fract(v) - 0.5) * uPitch.x * step(0.0, wave);
    r *= 0.90 + 0.22 * noise(vP * 1.1 + i);
    float s = dx / r;
    if (abs(s) >= 1.0) continue;
    if (uCount > 0 && outline(vP - back * vec2(dx, 0.0)) > fray(i)) continue;
    float round_ = sqrt(1.0 - s * s);
    float h = r * 0.8 * round_ + amp * 1.25 * wave;
    if (h > best) {
      best = h;
      float fiber = noise(vec2(s * 3.4 + v * 1.1 + i * 9.0, v * 0.9 + i));
      float fine = noise(vec2(s * 8.0 + v * 2.2 + i * 5.0, v * 2.0));
      col = warpColor(i, v) * (0.56 + 0.42 * fiber + 0.40 * fine) * mix(uKind == 0 ? 0.74 : 0.42, 1.0, smoothstep(-0.35, 0.9, wave));
      // the crown of each float catches the window
      float glint = 0.6 + 0.7 * hash2(vec2(i, floor(v)));
      if (uKind == 0) {
        // linen: a slim glint near the upper end, melting into the thread
        vec2 q = vec2((s - 0.22) / 0.50, (fract(v) - 0.38) / 0.27);
        col *= 0.84 + 0.80 * exp(-dot(q, q)) * step(0.0, wave) * glint;
      } else {
        col *= 0.70 + 0.95 * exp(-pow((s - 0.12) / 0.42, 2.0)) * smoothstep(0.15, 0.95, wave) * glint;
      }
      float slope = uWarpOnly ? 0.0 : -amp * 1.25 * 3.14159 / uPitch.y * sin(3.14159 * (v - 0.5)) * (mod(i, 2.0) < 0.5 ? 1.0 : -1.0);
      vec2 g = vec2(-0.8 * s / max(round_, 0.25), slope) ;
      g.x += (fiber - 0.5) * 0.9;
      n = normalize(vec3(-(transpose(uWeave) * g), 1.0));
      angle = warpAngle;
    }
  }
  // weft, side to side, flatter and greyer
  for (int a = -1; a <= 1 && !uWarpOnly; a++) {
    float j = floor(v) + float(a);
    float c = j + 0.5 + (hash1(j + 77.0 + uSeed) - 0.5) * 0.13 * loose;
    float dy = (v - c) * uPitch.y;
    float sgn = mod(j, 2.0) < 0.5 ? -1.0 : 1.0;
    float wave = cos(3.14159 * (u - 0.5)) * sgn;
    float slub = 0.74 + 0.58 * noise(vec2(u * 0.36, j * 5.1 + uSeed));
    float r = R * fat * 1.04 * mix(1.0, slub * (0.86 + 0.34 * hash1(j * 2.7 + 9.0)), loose);
    r *= mix(uKind == 0 ? 0.88 : (uKind == 5 ? 1.0 : 0.72), 1.0, smoothstep(-0.5, 0.8, wave)) * (0.90 + 0.22 * noise(vP * 1.1 + j + 50.0));
    float s = dy / r;
    if (abs(s) >= 1.0) continue;
    if (uCount > 0 && outline(vP - back * vec2(0.0, dy)) > fray(j + 300.0)) continue;
    float round_ = sqrt(1.0 - s * s);
    float h = r * 0.66 * round_ + amp * 0.80 * wave;
    if (h > best) {
      best = h;
      float fiber = noise(vec2(u * 0.9 + j, s * 3.4 + u * 1.1 + j * 9.0));
      float fine = noise(vec2(u * 2.0, s * 8.0 + u * 2.2 + j * 5.0));
      col = weftColor(j, u) * (0.56 + 0.42 * fiber + 0.40 * fine) * mix(uKind == 0 ? 0.80 : 0.55, 1.0, smoothstep(-0.3, 0.9, wave));
      float slope = -amp * 0.80 * 3.14159 / uPitch.x * sin(3.14159 * (u - 0.5)) * sgn;
      vec2 g = vec2(slope, -0.66 * s / max(round_, 0.25));
      g.y += (fiber - 0.5) * 0.9;
      n = normalize(vec3(-(transpose(uWeave) * g), 1.0));
      angle = weftAngle;
    }
  }

  if (best < -1e5) {
    // a hole between threads
    if (uKind == 5 || uWarpOnly || (uCount > 0 && edge > -2.0)) discard;
    best = -R * (uKind == 0 ? 0.5 : 1.7);
    col = uKind == 0 ? vec3(0.235, 0.236, 0.226) : (uKind == 1 ? vec3(0.05) : vec3(0.012, 0.017, 0.05));
    if (uKind == 3) col = vec3(0.13, 0.007, 0.004);
    if (uKind == 4) col = print_(vP) * 0.22;
    if (uKind == 6) col = vec3(0.50, 0.47, 0.40);
  }

  float lift = 0.0;
  if (uCount > 0) {
    // a cut scrap lies low at its edge and pillows in the middle
    lift = uZ + (uKind == 5 ? 0.3 : 2.2) * smoothstep(0.0, 12.0, -edge) + (noise(vP * 0.05 + uSeed) - 0.5) * 1.6;
  }
  // lint: short fibres standing off every thread
  float lint = noise(vP * 2.3) - 0.5, lint2 = noise(vP.yx * 2.1 + 40.0) - 0.5;
  n = normalize(n + vec3(lint, lint2, 0.0) * (uKind == 2 ? 0.35 : 0.75));
  if (uKind == 0) {
    n = normalize(vec3(n.xy * 0.55, n.z));
    col *= 0.80 + 0.26 * noise(vP * 1.7 + 9.0); // fibre haze across the threads
    // soft pinholes where four threads meet
    vec2 k = 0.5 - abs(fract(vec2(u, v)) - 0.5);
    float hole = exp(-dot(k * k, vec2(1.0 / 0.035, 1.0 / 0.018)));
    col *= uTint * mix(vec3(1.0), vec3(1.0, 0.90, 0.74), uThread.w * smoothstep(0.55, 0.85, noise(vP * vec2(0.022, 0.009) + 21.0)));
    col *= 1.0 - min(uHole * hole * (0.45 + 0.75 * noise(vP * 0.13 + 70.0)), 0.92);
  }
  n.xy = turn(bent) * n.xy;
  angle += bent;
  emit(col, uKind == 0 ? 0.13 : (uKind == 1 ? 0.22 : 0.34), n, angle, (uKind == 0 ? best * 0.24 : best) + lift, uLayer);
  if (uTimes > 0) {
    vec2 f = clamp((vec2(u, v) - uSpan.xy) / (uSpan.zw - uSpan.xy), 0.0, 1.0);
    float t = mix(uWoven.x, uWoven.y, f.x * 0.7 + f.y * 0.3); // warp, strung side to side
    if (!uWarpOnly) {
      // weft, one row at a time, the shuttle turning back at each edge
      float across = mod(floor(v), 2.0) < 0.5 ? f.x : 1.0 - f.x;
      t = mix(uWoven.z, uWoven.w, clamp((floor(v) - uSpan.y + across) / (uSpan.w - uSpan.y + 1.0), 0.0, 1.0));
    }
    oShape = vec4(uKind == 0 || uTimes == 2 ? -1.0 : t, 0.0, 0.0, 0.0);
  }
}`;

export const THREAD_VERT = /* glsl */ `#version 300 es
in vec3 aPos;     // x y height
in vec4 aDir;     // tangent xy, slope, across -1..1
in vec4 aShape;   // half width, distance along, seed, roll in the ply
in vec4 aColor;   // rgb, gloss
in vec3 aAlpha;   // alpha, joint, layer
in vec2 aTime;    // the second it is sewn, 1 if it covers other stitches
uniform bool uUnder; // only what lies underneath
out float vTime;
out float vOver;
out float vLayer;
uniform vec4 uView;
uniform vec2 uJitter;
${JOINTS}
out vec4 vDir;
out vec4 vShape;
out vec4 vColor;
out float vZ;
out float vAlpha;
void main() {
  vDir = aDir; vShape = aShape; vColor = aColor; vZ = aPos.z; vAlpha = aAlpha.x; vLayer = aAlpha.z;
  vec2 p = aPos.xy;
  int j = int(aAlpha.y + 0.5);
  for (int k = 0; k < 2 && j > 0; k++) {
    float a = bendAt(j, p);
    p = uJoint[j].xy + turn(a) * (p - uJoint[j].xy);
    vDir.xy = turn(a) * vDir.xy;
    j = uParent[j];
  }
  vec2 c = (p - uView.xy) / uView.zw;
  gl_Position = vec4(c.x + uJitter.x, -c.y + uJitter.y, 0.0, 1.0);
  vTime = aTime.x;
  vOver = aTime.y;
  if (uUnder && aTime.y > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

export const THREAD_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec4 vDir;
in vec4 vShape;
in vec4 vColor;
in float vZ;
in float vAlpha;
in float vLayer;
in float vTime;
in float vOver;
uniform float uPass;
${NOISE}
${OUT}
void main() {
  if (vAlpha < 1.0 && hash2(gl_FragCoord.xy + uPass * 17.31) > vAlpha) discard;
  float s = clamp(vDir.w, -1.0, 1.0);
  float hw = vShape.x, along = vShape.y, seed = vShape.z, roll = vShape.w;
  float hair = hash2(floor(vec2(along * 1.3, s * 2.0 + 40.0)) + seed * 71.0);
  if (abs(s) > 0.55 + 0.45 * hair) discard;
  float round_ = sqrt(max(1.0 - s * s, 0.0));
  vec2 t = normalize(vDir.xy);
  vec2 side = vec2(-t.y, t.x);
  // filaments wind slowly round the strand
  float f1 = noise(vec2(s * 2.6 + along * 0.10 + seed * 91.0, along * 0.07 + seed * 13.0));
  float f2 = noise(vec2(s * 6.0 - along * 0.16 + seed * 37.0, along * 0.13));
  float across = s * 0.75 + roll * 0.62 + (f1 - 0.5) * 1.0 + (f2 - 0.5) * 0.9;
  vec3 n = normalize(vec3(side * across - t * vDir.z, 0.85));
  vec3 col = vColor.rgb * (0.46 + 0.56 * f1 + 0.48 * f2);
  emit(col, vColor.a * (0.65 + 0.7 * f2), n, atan(t.y, t.x), vZ + hw * round_, vLayer);
  if (uTimes > 0) oShape = vec4(uTimes == 2 && vOver < 0.5 ? -1.0 : vTime, 0.0, 0.0, 0.0);
}`;

export const FULL_VERT = /* glsl */ `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() { vUv = aPos; gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0); }`;

export const LIGHT_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uColor;
uniform sampler2D uShape;
uniform vec4 uView;
uniform vec4 uRand;
uniform float uPass;
uniform vec3 uValley; // where the cloth dips: x, width, depth
uniform float uPool;  // how much dark gathers beside the figure
uniform float uRelief; // how tall things look to the light, 1 for true height
out vec4 oLit;
${NOISE}

vec2 toUv(vec2 d) { return vec2(d.x, -d.y) / (2.0 * uView.zw); }

void main() {
  vec4 c = texture(uColor, vUv), g = texture(uShape, vUv);
  vec3 albedo = c.rgb * c.rgb;
  float gloss = c.a, h = g.a;
  vec3 N = vec3(g.xy, sqrt(max(1.0 - dot(g.xy, g.xy), 0.0)));
  vec2 P = uView.xy + vec2(vUv.x * 2.0 - 1.0, 1.0 - vUv.y * 2.0) * uView.zw;

  float r1 = hash2(gl_FragCoord.xy + uRand.xy * 611.0);
  float r2 = hash2(gl_FragCoord.yx + uRand.zw * 377.0);

  // a window up and to the right: wide, so its shadows are soft
  float az = -0.80 + (uRand.x - 0.5) * 0.85;
  float el = mix(0.13, 0.85, uRand.y);
  vec2 Ld = vec2(cos(az), sin(az));
  vec3 L = normalize(vec3(Ld, 0.95));

  float lit = 1.0;
  for (int i = 0; i < 18; i++) {
    float k = (float(i) + r1) / 18.0;
    float d = 0.7 + 58.0 * k * k;
    float o = (texture(uShape, vUv + toUv(Ld * d)).a - h) * uRelief - (0.35 + d * el);
    lit = min(lit, 1.0 - smoothstep(0.0, 1.1, o));
  }

  // sky occlusion, tight for the weave and wide for the figure
  float occ = 0.0;
  for (int i = 0; i < 10; i++) {
    float a = 6.28318 * (float(i) + r2) / 10.0;
    float d = i % 2 == 0 ? mix(1.2, 5.0, r1) : mix(6.0, 22.0, r1);
    float o = (texture(uShape, vUv + toUv(vec2(cos(a), sin(a)) * d)).a - h) * uRelief / d;
    occ += clamp(o - 0.08, 0.0, 1.1);
  }
  float ao = 1.0 / (1.0 + occ * 0.36);
  ao *= ao;

  float ndl = 1.42 * pow(max((dot(N, L) + 0.22) / 1.22, 0.0), 2.1);

  // thread sheen: light glances off along the strand, not at a point
  vec2 t2 = vec2(cos(g.z), sin(g.z));
  vec3 T = normalize(vec3(t2, 0.0) - N * dot(vec3(t2, 0.0), N));
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float th = dot(T, H);
  float sinTH = sqrt(max(1.0 - th * th, 0.0));
  float spec = pow(sinTH, 46.0) * smoothstep(0.55, 1.0, dot(N, H)) * gloss;

  // the cloth is not flat: a soft valley left of the figure, as in the photo
  float valley = exp(-pow((P.x - uValley.x + (P.y - 400.0) * 0.10) / uValley.y, 2.0)) * (1.0 - smoothstep(520.0, 860.0, P.y));
  float drape = 1.03 - uValley.z * valley;
  drape *= 0.95 + 0.12 * noise(P * vec2(0.0052, 0.0031) + 4.0);

  // light that never reaches the cloth on the far side of the figure
  float pool = 0.0;
  for (int i = 0; i < 8; i++) {
    float d = 3.0 + 40.0 * (float(i) + r2) / 8.0;
    float o = texture(uShape, vUv + toUv(Ld * d)).a - h - 3.5;
    pool += clamp(o / 7.0, 0.0, 1.0) * (1.0 - d / 60.0);
  }
  vec3 dim = mix(vec3(1.0), vec3(0.33, 0.275, 0.245), uPool * min(pool / 4.4, 1.0));

  vec3 key = vec3(1.0, 0.985, 0.955) * 1.16 * ndl * lit;
  vec3 sky = mix(vec3(0.62, 0.56, 0.52), vec3(0.92, 0.96, 1.0), lit) * 0.33 * ao;
  vec3 bounce = vec3(1.0, 0.72, 0.52) * 0.045 * (1.0 - lit) * ao;
  vec3 col = albedo * (key + sky + bounce) * drape;
  col += (albedo * 1.6 + 0.055) * spec * 1.5 * lit * ao * drape;
  oLit = vec4(col * dim, 1.0);
}`;

export const PRESENT_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSum;
uniform float uPasses;
uniform vec2 uOrigin;
out vec4 oFrag;
${NOISE}
void main() {
  vec3 c = texture(uSum, vUv).rgb / uPasses;
  c = c / (1.0 + max(c - 0.72, 0.0) * 0.8);
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
  c = mix(vec3(0.068, 0.066, 0.070), vec3(1.0), c);
  c += (hash2(gl_FragCoord.xy + uOrigin) - 0.5) * 0.022;
  oFrag = vec4(c, 1.0);
}`;

// puts one finished pose back on the page, pixel for pixel
export const COPY_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uPose;
uniform vec2 uOrigin;
out vec4 oFrag;
void main() { oFrag = texelFetch(uPose, ivec2(gl_FragCoord.xy - uOrigin), 0); }`;

// Bare cloth has no sewing time of its own. It takes the time of the nearest
// stitch, so a shadow arrives with the thread that casts it.
export const SPREAD_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uShape;
uniform vec4 uView;
uniform int uSteps; // how far to look
out vec4 oTime;
void main() {
  float t = texture(uShape, vUv).x;
  if (t < 0.0) {
    t = 0.0;
    for (int i = 0; i < uSteps && t <= 0.0; i++) {
      float d = 0.8 * pow(1.62, float(i));
      for (int k = 0; k < 12; k++) {
        float a = -0.80 + 6.28318 * float(k) / 12.0;
        float o = texture(uShape, vUv + vec2(cos(a), -sin(a)) * d / (2.0 * uView.zw)).x;
        if (o >= 0.0 && (t <= 0.0 || o < t)) t = o;
      }
    }
  }
  oTime = vec4(t);
}`;

// bare cloth, strung warp, everything laid flat, then the stitches that cover it,
// each pixel at its own second
export const SEW_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uBare;
uniform sampler2D uStrung;
uniform sampler2D uLaid;
uniform sampler2D uDone;
uniform sampler2D uWhen; // strung, laid, done
uniform float uNow;
uniform float uFade;     // 0 to 1 for a plain fade, negative to sew
out vec4 oFrag;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec3 c = texelFetch(uBare, p, 0).rgb, done = texelFetch(uDone, p, 0).rgb;
  if (uFade >= 0.0) {
    c = mix(c, done, uFade);
  } else {
    vec3 when = texelFetch(uWhen, p, 0).xyz;
    when.z = max(when.y, when.z);
    vec3 k = smoothstep(when, when + 0.10, vec3(uNow));
    c = mix(c, texelFetch(uStrung, p, 0).rgb, k.x);
    c = mix(c, texelFetch(uLaid, p, 0).rgb, k.y);
    c = mix(c, done, k.z);
  }
  oFrag = vec4(c, 1.0);
}`;
