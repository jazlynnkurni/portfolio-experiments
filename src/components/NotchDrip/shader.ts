// The notch and its drip as one signed distance field, drawn crisp.
// Every part (the notch pill, the drop, up to three tapered thread segments
// and a satellite droplet) is a distance function joined with a smooth min,
// so the joins are real fillets with a pixel-exact edge, not a blurred goo.
// Coordinates are stage CSS pixels, y down.

export const VERT = /* glsl */ `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const FRAG = /* glsl */ `
precision highp float;

uniform vec2  uRes;     // canvas size, device px
uniform float uDpr;
uniform vec2  uOrigin;  // canvas top left, stage CSS px
uniform vec4  uPill;    // cx, bottom y, half width, corner radius
uniform vec4  uDrop;    // cx, cy, rx, ry (rx 0 hides it)
uniform vec4  uSeg[3];  // y1, r1, y2, r2 along x = cx (radii 0 hide it)
uniform vec2  uSat;     // y, r (r 0 hides it)
uniform float uK;       // smooth min size, px
uniform float uGloss;

float smin(float a, float b, float k) {
  if (k <= 0.0) return min(a, b);
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// iq's uneven capsule: radius r1 at the origin, r2 at (0, h)
float sdUneven(vec2 p, float r1, float r2, float h) {
  p.x = abs(p.x);
  float b = (r1 - r2) / h;
  float a = sqrt(max(1.0 - b * b, 0.0));
  float k = dot(p, vec2(-b, a));
  if (k < 0.0) return length(p) - r1;
  if (k > a * h) return length(p - vec2(0.0, h)) - r2;
  return dot(p, vec2(a, b)) - r1;
}

float seg(vec2 p, vec4 s) {
  if (s.y <= 0.0 && s.w <= 0.0) return 1e5;
  float r1 = max(s.y, 0.0);
  float r2 = max(s.w, 0.0);
  float h = s.z - s.x;
  vec2 q = vec2(p.x - uPill.x, p.y - s.x);
  if (h <= abs(r1 - r2) + 0.01) return min(length(q) - r1, length(q - vec2(0.0, h)) - r2);
  return sdUneven(q, r1, r2, h);
}

float scene(vec2 p) {
  float top = -60.0;
  vec2 c = vec2(uPill.x, (uPill.y + top) * 0.5);
  vec2 b = vec2(uPill.z, (uPill.y - top) * 0.5);
  float d = sdRoundBox(p - c, b, uPill.w);
  if (uDrop.z > 0.0) {
    vec2 q = (p - uDrop.xy) / uDrop.zw;
    d = smin(d, (length(q) - 1.0) * min(uDrop.z, uDrop.w), uK);
  }
  for (int i = 0; i < 3; i++) d = smin(d, seg(p, uSeg[i]), uK);
  if (uSat.y > 0.0) d = smin(d, length(p - vec2(uPill.x, uSat.x)) - uSat.y, uK * 0.6);
  return d;
}

void main() {
  vec2 p = uOrigin + vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  float d = scene(p);
  float alpha = clamp(0.5 - d * uDpr, 0.0, 1.0);
  if (alpha <= 0.0) { gl_FragColor = vec4(0.0); return; }

  vec3 col = vec3(0.0);
  if (uGloss > 0.0) {
    // a dome over the shape: the normal tips outward near the edge, so a
    // light from the top left lands as a soft highlight and a thin rim
    float e = 0.75;
    vec2 g = vec2(scene(p + vec2(e, 0.0)) - scene(p - vec2(e, 0.0)),
                  scene(p + vec2(0.0, e)) - scene(p - vec2(0.0, e))) / (2.0 * e);
    float t = clamp(-d / 26.0, 0.0, 1.0);
    vec3 n = normalize(vec3(g * (1.0 - t) * 1.7, 1.0));
    vec3 L = normalize(vec3(-0.45, -0.75, 0.6));
    vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
    float spec = pow(max(dot(n, H), 0.0), 70.0);
    float rim = pow(1.0 - n.z, 2.0);
    // keep the real notch matte: gloss only below it
    float below = smoothstep(uPill.y - 4.0, uPill.y + 18.0, p.y);
    col = vec3(spec * 0.85 + rim * 0.12) * uGloss * below;
  }
  gl_FragColor = vec4(col * alpha, alpha);
}
`;
