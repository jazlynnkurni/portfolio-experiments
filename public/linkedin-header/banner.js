/* LinkedIn header, 1584 x 396, no type. Every mark is the site's own frosted vellum
   (sheets-gl.js, copied from portfolio public/ untouched), drawn with the leader's one
   change so a sheet may also be a capsule. Five compositions, ?d=1..5. The lower left
   stays quiet because LinkedIn lays the profile photo over it. */
import { VERT, FRAG_SCENE, FRAG_POST, buildProgram, makeTarget, hexLin, pigment } from './sheets-gl.js';

const W = 1584, H = 396, UNIT = 650, MAX = 24;
/* her eight, locked 2026-09-23: two creams, two greys, mauve, sage, lilac grey, cream */
const SWATCH = ['#dfddc8', '#c7c7c7', '#827a85', '#9ba69c', '#c4c1c8', '#dfddc8', '#c2beb3', '#dfdac8'];
const PAPER = '#FAF9F7', CHARCOAL = '#1C1A17';
/* the post pass's print curve crushes a charcoal ground, so the shader is handed the value that comes OUT as #1C1A17 (the site's phone does the same) */
const CHARCOAL_IN = '#32302D';
const STYLE = { fibre: 0.35, edge: 0.240, sheen: 0.95, grain: 0.30 };   /* frosted glass, cut edge */

/* the formation, placed by hand and off balance: a clump whose weight sits on the golden line
   (x 979), two sheets drifting off it, real empty paper either side, cut only top and bottom */
const FORMATION = [
  { x: 990, y: -20, r: 84, ink: 4 }, { x: 930, y: 150, r: 132, ink: 3 }, { x: 1120, y: 60, r: 104, ink: 0 },
  { x: 850, y: 330, r: 96, ink: 6 }, { x: 1060, y: 260, r: 118, ink: 2 },
  { x: 1290, y: 210, r: 72, ink: 1 }, { x: 1400, y: 330, r: 52, ink: 7 },
];

const DIRECTIONS = {
  /* 1 · the hero formation on paper */
  1: { dark: false, light: [980, 120], shapes: FORMATION },
  /* 2 · the same formation in dark mode, where stacked sheets add light */
  2: { dark: true, light: [980, 120], shapes: FORMATION },
  /* 3 · the phone arrival, frozen mid push: the sheets blown to every edge but the photo's */
  3: { dark: false, light: [900, 120], shapes: [
    { x: 60, y: -50, r: 96, ink: 3 }, { x: 300, y: -90, r: 140, ink: 0 }, { x: 760, y: -70, r: 118, ink: 6 },
    { x: 930, y: -30, r: 70, ink: 2 }, { x: 1380, y: -60, r: 150, ink: 7 }, { x: 1660, y: 150, r: 126, ink: 1 },
    { x: 1500, y: 440, r: 92, ink: 4 }, { x: 1150, y: 480, r: 128, ink: 3 }, { x: 1010, y: 440, r: 60, ink: 5 },
  ] },
  /* 4 · close in: three sheets large enough that the frost, the cut edge and the tinted overlap read */
  4: { dark: false, light: [1080, 120], shapes: [
    { x: 960, y: 150, r: 270, ink: 3, op: 0.62 }, { x: 1240, y: 300, r: 270, ink: 2, op: 0.62 }, { x: 1300, y: -70, r: 190, ink: 0, op: 0.8 },
  ] },
  /* 5 · the leader: the project list's vellum pipes, sage then mauve, every one ending at the card's edge */
  5: { dark: false, light: [1150, 198], shapes: [820, 640, 980, 720, 900, 600, 860].map((x0, i) => {
    const y = 198 + (i - 3) * 44, x1 = 1440;
    return { pipe: true, x0, x1, y, w: 4, ink: i % 2 ? 2 : 3 };
  }) },
};

function mulberry(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* the leader's change: a sheet with a half length in uD2.w is a disc stretched along a segment */
const SCENE = FRAG_SCENE
  .replace('vec2 v = p - d0.xy;',
    'vec2 vw = p - d0.xy; vec2 v = vw;\n    if (uD2[i].w > 0.0) { vec2 ax = vec2(cos(d0.w), sin(d0.w)); v = vw - ax * clamp(dot(vw, ax), -uD2[i].w, uD2[i].w); }')
  .replace('vec2 q = inr * v + vec2(seed', 'vec2 q = inr * vw + vec2(seed');

export function mountBanner(cv, n) { mountScene(cv, DIRECTIONS[n] || DIRECTIONS[1], W, H); }

/* any size: the web icons use the same scene at 512 x 512 */
export function mountScene(cv, dir, W, H) {
  document.documentElement.setAttribute('data-theme', dir.dark ? 'dark' : 'light');
  document.body.style.background = dir.dark ? CHARCOAL : PAPER;
  const gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
  if (!gl) { document.body.dataset.gl = 'error'; return; }
  const scene = buildProgram(gl, VERT, SCENE, 'banner'), post = buildProgram(gl, VERT, FRAG_POST, 'banner-post');
  const dpr = Math.min(2, devicePixelRatio || 1), PW = Math.round(W * dpr), PH = Math.round(H * dpr);
  cv.width = PW; cv.height = PH;
  const target = makeTarget(gl, PW, PH, null);
  const toU = (x, y) => [(x - W / 2) / UNIT, (H / 2 - y) / UNIT];
  const rnd = mulberry(20260913);
  const D0 = new Float32Array(MAX * 4), D1 = new Float32Array(MAX * 4), D2 = new Float32Array(MAX * 4);
  const shapes = dir.shapes.slice(0, MAX);
  shapes.forEach((s, i) => {
    const o = i * 4, hex = SWATCH[s.ink], t = hexLin(dir.dark ? hex : pigment(hex));
    const rot = rnd() * Math.PI * 2, op = s.op ?? 0.84 + rnd() * 0.38, seed = rnd() * 100;
    if (s.pipe) {
      const [ax, ay] = toU(s.x0, s.y), [bx, by] = toU(s.x1, s.y);
      D0[o] = (ax + bx) / 2; D0[o + 1] = (ay + by) / 2; D0[o + 2] = s.w / 2 / UNIT; D0[o + 3] = 0;
      D1[o + 3] = dir.dark ? (s.ink === 2 ? 6.5 : 4.5) : 1.0;
      D2[o] = 3.1 + i; D2[o + 3] = Math.hypot(bx - ax, by - ay) / 2;
    } else {
      const [ux, uy] = toU(s.x, s.y);
      D0[o] = ux; D0[o + 1] = uy; D0[o + 2] = s.r / UNIT; D0[o + 3] = rot;
      D1[o + 3] = op; D2[o] = seed; D2[o + 3] = 0;
    }
    D1[o] = t[0]; D1[o + 1] = t[1]; D1[o + 2] = t[2]; D2[o + 1] = 0; D2[o + 2] = 1;
  });
  const ground = hexLin(dir.dark ? CHARCOAL_IN : PAPER), paper = hexLin(PAPER), [lx, ly] = toU(dir.light[0], dir.light[1]);
  gl.bindVertexArray(gl.createVertexArray()); gl.disable(gl.BLEND);
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo); gl.viewport(0, 0, PW, PH);
  gl.useProgram(scene.program); const u = scene.u;
  gl.uniform4f(u.uFrame, PW * 0.5, PH * 0.5, UNIT * dpr * 0.5, 0);
  gl.uniform1i(u.uCount, shapes.length);
  gl.uniform4fv(u.uD0, D0); gl.uniform4fv(u.uD1, D1); gl.uniform4fv(u.uD2, D2);
  gl.uniform1f(u.uOpacity, dir.dark ? 0.115 : 1.15);
  gl.uniform1i(u.uStyle, 2);
  gl.uniform1f(u.uTintSpread, 1.0); gl.uniform1f(u.uFibre, STYLE.fibre); gl.uniform1f(u.uEdge, STYLE.edge); gl.uniform1f(u.uSheen, STYLE.sheen);
  gl.uniform1f(u.uFeather, 0.0);
  gl.uniform2f(u.uLight, lx, ly);
  gl.uniform1f(u.uEncode, target.encode); gl.uniform1f(u.uMode, dir.dark ? 0 : 1);
  gl.uniform3f(u.uGround, ground[0], ground[1], ground[2]); gl.uniform3f(u.uPaper, paper[0], paper[1], paper[2]);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, PW, PH);
  gl.useProgram(post.program);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, target.tex);
  gl.uniform1i(post.u.uTex, 0); gl.uniform2f(post.u.uRes, PW, PH); gl.uniform1i(post.u.uStyle, 2);
  gl.uniform1f(post.u.uGrain, dir.dark ? STYLE.grain : 0.22); gl.uniform1f(post.u.uEncode, target.encode); gl.uniform1f(post.u.uMode, dir.dark ? 0 : 1);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  document.body.dataset.gl = 'ok';
}
