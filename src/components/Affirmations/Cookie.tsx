"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { useViewport } from "./CrumpledNote";
import { CELLS, EPS, FOLDS, THICK, crumpleCanvas, noteSize, paintSheet, unfoldHint, visibleAt } from "./FoldedNote";
import Shell from "./Shell";
import { curve, ms, num, rad, rgb, rgba, token } from "./system";
import { reduced, useToday, type Affirmation } from "./today";
import "./system.css";
import s from "./cookie.module.css";

/*
 * 1 · Cookie. A baked fortune cookie, built the way one is made: a thin disc
 * folded in half over its diameter, then the fold bent over a rim so the
 * open edges flare into two lobes. It has real thickness, a toasted rim and
 * a pale middle, speckle and pores.
 *
 * One object, one renderer, start to end. The cookie comes to you. Tap and it
 * snaps at the bend along a jagged break, and the note inside shows between
 * the halves: the very note folded three times, not a stand-in. Tap and it
 * comes forward to the reader while the halves fall away; tap three more
 * times and it unfolds, last fold first, into the day. Nothing is swapped.
 */

const T = 0.042; // dough thickness
const R0 = 0.56; // radius of the fold's cross-section
const RB = 0.68; // radius of the arch the crease is bent into

// camera: fov and where it sits; the note comes forward to D from the eye
const FOV = 32;
const EYE = new THREE.Vector3(0, 1.5, 4.1);
const D = 2.6;
// the closed note inside the cookie: its width in world units, and where it
// rises from and to as the halves part, in the cookie's own frame
const SLOT_W = 0.46;
const SLOT_Y0 = -0.14;
const SLOT_Y1 = 0.1;
const SLOT_Z = 0.02;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

// the break runs across the bend, jagged, the same for both halves so they fit
function breakAt(x: number) {
  const e = 1 - Math.pow(Math.abs(x), 6);
  return e * (0.035 * Math.sin(x * 17.3) + 0.022 * Math.sin(x * 41.7 + 1.3) + 0.012 * Math.sin(x * 93.1));
}

function place(x: number, y: number) {
  // fold the disc over its diameter (the y axis): x becomes an arc. Near the
  // middle the bend squeezes the open edges, so the two walls spread apart
  const r0 = R0 * (1 + 0.35 * Math.exp(-((y / 0.42) ** 2)));
  const th = x / r0;
  let X = r0 * Math.sin(th);
  let Z = r0 * (1 - Math.cos(th));
  // and in the middle each wall buckles inward into the groove between the
  // two lobes, deepest at the open edge, nothing at the crease
  const ax = Math.min(1, Math.abs(x));
  const w = 0.05 + 0.2 * ax;
  X *= 1 - 0.8 * Math.exp(-((y / w) ** 2)) * (ax * ax * (3 - 2 * ax));
  // a little hand-made unevenness
  Z += 0.012 * Math.sin(5.1 * x + 2.3 * y) + 0.008 * Math.sin(11.7 * y - 3.1 * x);
  X += 0.006 * Math.sin(9.3 * y);
  // bend the fold into an arch: the crease runs over the top, the tips come
  // down, the open edges gather underneath into the pocket
  const phi = y / RB;
  const r = RB - Z;
  const sy = r * Math.sin(phi);
  const sz = RB - r * Math.cos(phi);
  // world: crease left to right, open side down, one wall toward the camera
  return new THREE.Vector3(sy, -sz + 0.32, X);
}

/** one half of the cookie, either side of the break, with thickness */
function halfGeometry(side: 1 | -1) {
  const NU = 96;
  const NV = 40;
  const mid: THREE.Vector3[][] = [];
  const uvs: [number, number][][] = [];
  for (let j = 0; j <= NV; j++) {
    const row: THREE.Vector3[] = [];
    const urow: [number, number][] = [];
    const v = j / NV;
    for (let i = 0; i <= NU; i++) {
      const x = (-1 + (2 * i) / NU) * 0.999;
      const yo = side * Math.sqrt(1 - x * x);
      const y = lerp(breakAt(x), yo, Math.pow(v, 0.9));
      row.push(place(x, y));
      urow.push([(x + 1) / 2, (y + 1) / 2]);
    }
    mid.push(row);
    uvs.push(urow);
  }

  // normals from the grid, falling back to a neighbour where the grid pinches
  const nrm: THREE.Vector3[][] = [];
  const du = new THREE.Vector3();
  const dv = new THREE.Vector3();
  for (let j = 0; j <= NV; j++) {
    const row: THREE.Vector3[] = [];
    for (let i = 0; i <= NU; i++) {
      du.subVectors(mid[j][Math.min(NU, i + 1)], mid[j][Math.max(0, i - 1)]);
      dv.subVectors(mid[Math.min(NV, j + 1)][i], mid[Math.max(0, j - 1)][i]);
      const n = new THREE.Vector3().crossVectors(du, dv);
      if (side === -1) n.negate();
      row.push(n.lengthSq() > 1e-12 ? n.normalize() : new THREE.Vector3());
    }
    for (let i = 0; i <= NU; i++) {
      if (row[i].lengthSq() === 0) {
        const k = i < NU / 2 ? i + 1 : i - 1;
        row[i] = (row[k].lengthSq() ? row[k] : new THREE.Vector3(0, 0, 1)).clone();
      }
    }
    nrm.push(row);
  }

  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const W = NU + 1;
  const push = (p: THREE.Vector3, u: [number, number]) => {
    pos.push(p.x, p.y, p.z);
    uv.push(u[0], u[1]);
    return pos.length / 3 - 1;
  };

  // outer and inner skins
  const skin = (off: number) => {
    const base = pos.length / 3;
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) push(mid[j][i].clone().addScaledVector(nrm[j][i], off), uvs[j][i]);
    return base;
  };
  const a = skin(T / 2);
  const b = skin(-T / 2);
  for (let j = 0; j < NV; j++) {
    for (let i = 0; i < NU; i++) {
      const p = j * W + i;
      const flip = side === 1;
      const q = [p, p + 1, p + W, p + 1, p + W + 1, p + W];
      const o = flip ? q : [q[0], q[2], q[1], q[3], q[5], q[4]];
      idx.push(...o.map((k) => a + k));
      idx.push(...[o[0], o[2], o[1], o[3], o[5], o[4]].map((k) => b + k));
    }
  }

  // the two cut edges: the break (pale crumb inside) and the baked rim
  const edge = (j: number, crumb: boolean) => {
    const top: number[] = [];
    const bot: number[] = [];
    for (let i = 0; i <= NU; i++) {
      const u: [number, number] = crumb ? [0.03 + (i / NU) * 0.06, 0.03] : uvs[j][i];
      top.push(push(mid[j][i].clone().addScaledVector(nrm[j][i], T / 2), u));
      bot.push(push(mid[j][i].clone().addScaledVector(nrm[j][i], -T / 2), crumb ? [u[0], 0.06] : u));
    }
    for (let i = 0; i < NU; i++) idx.push(top[i], bot[i], top[i + 1], top[i + 1], bot[i], bot[i + 1]);
  };
  edge(0, true);
  edge(NV, false);

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** seeded random so the bake is the same every visit */
function rng(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// the bump map is a height field: mid grey is flat
const FLAT = 128;

/** colour and bump maps: pale middle, toasted rim, mottling, speckle, pores */
function bake() {
  const N = 1024;
  const r = rng(20261202);
  const col = document.createElement("canvas");
  col.width = col.height = N;
  const c = col.getContext("2d")!;
  // crumb colour everywhere first; the corners are the break's crumb patch
  c.fillStyle = rgba("--aff-dough-crumb", 1);
  c.fillRect(0, 0, N, N);
  const g = c.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
  g.addColorStop(0, rgba("--aff-dough-centre", 1));
  g.addColorStop(0.5, rgba("--aff-dough-mid", 1));
  g.addColorStop(0.78, rgba("--aff-dough-warm", 1));
  g.addColorStop(0.92, rgba("--aff-dough-toast", 1));
  g.addColorStop(1, rgba("--aff-dough-rim", 1));
  c.fillStyle = g;
  c.beginPath();
  c.arc(N / 2, N / 2, N / 2, 0, Math.PI * 2);
  c.fill();
  // uneven bake: soft light and dark patches
  for (let i = 0; i < 2600; i++) {
    const x = r() * N;
    const y = r() * N;
    const rad = 4 + r() * 22;
    const dark = r() < 0.55;
    c.fillStyle = rgba(dark ? "--aff-dough-dark" : "--aff-dough-light", 0.03 + r() * 0.05);
    c.beginPath();
    c.arc(x, y, rad, 0, Math.PI * 2);
    c.fill();
  }
  // speckle
  const [sr, sg, sb] = rgb("--aff-dough-speckle");
  for (let i = 0; i < 9000; i++) {
    c.fillStyle = `rgba(${sr + r() * 40},${sg + r() * 30},${sb + r() * 20},${0.12 + r() * 0.25})`;
    c.beginPath();
    c.arc(r() * N, r() * N, 0.4 + r() * 1.3, 0, Math.PI * 2);
    c.fill();
  }
  // pores in the crumb patch
  for (let i = 0; i < 400; i++) {
    c.fillStyle = rgba("--aff-dough-pore", 0.2 + r() * 0.3);
    c.beginPath();
    c.arc(r() * 110, r() * 110, 0.6 + r() * 2, 0, Math.PI * 2);
    c.fill();
  }

  const bmp = document.createElement("canvas");
  bmp.width = bmp.height = N;
  const b = bmp.getContext("2d")!;
  b.fillStyle = `rgb(${FLAT},${FLAT},${FLAT})`;
  b.fillRect(0, 0, N, N);
  for (let i = 0; i < 5000; i++) {
    const v = Math.round(110 + r() * 40);
    b.fillStyle = `rgba(${v},${v},${v},0.35)`;
    b.beginPath();
    b.arc(r() * N, r() * N, 1 + r() * 6, 0, Math.PI * 2);
    b.fill();
  }
  for (let i = 0; i < 2200; i++) {
    const v = 40;
    b.fillStyle = `rgba(${v},${v},${v},${0.3 + r() * 0.4})`;
    b.beginPath();
    b.arc(r() * N, r() * N, 0.5 + r() * 1.4, 0, Math.PI * 2);
    b.fill();
  }

  const map = new THREE.CanvasTexture(col);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(bmp);
  return { map, bump };
}

/** a soft pool of shade for the cookie to sit in */
function contactTexture() {
  const n = 128;
  const cv = document.createElement("canvas");
  cv.width = cv.height = n;
  const g = cv.getContext("2d")!;
  const gr = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  gr.addColorStop(0, rgba("--aff-contact", 1));
  gr.addColorStop(0.45, rgba("--aff-contact", 0.55));
  gr.addColorStop(1, rgba("--aff-contact", 0));
  g.fillStyle = gr;
  g.fillRect(0, 0, n, n);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * One cell of the note, front (the printed inside) and back (the crumpled
 * outside), in px, top left at the origin, y up. Each face maps its own
 * region of the sheet; the back is turned over the way the HTML note's is.
 */
function cellGeometry(w: number, h: number, r: number, c: number) {
  const cw = w / 2;
  const ch = h / 4;
  const W = cw + 0.5;
  const H = ch + 0.5;
  const face = (x0: number, y0: number, back: boolean) => {
    const g = new THREE.PlaneGeometry(W, H);
    const p = g.attributes.position as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const lx = p.getX(i) + W / 2;
      const ly = H / 2 - p.getY(i);
      uv.setXY(i, (x0 + lx) / w, 1 - (y0 + ly) / h);
    }
    if (back) g.rotateY(Math.PI);
    g.translate(W / 2, -H / 2, 0);
    return g;
  };
  return { front: face(c * cw, r * ch, false), back: face((1 - c) * cw, r * ch, true) };
}

/*
 * The note's one shadow, the same three layers as --aff-elevation-note: a
 * hairline ring, a near shadow and a far one, each an exact Gaussian-blurred
 * box (erf), on a plane just behind whatever part of the note is open, and
 * clipped out under the box the way box-shadow is.
 */
const shadowVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const shadowFrag = /* glsl */ `
uniform vec2 uHalf;
uniform vec2 uExtent;
uniform vec3 uColor;
uniform float uOpacity;
uniform vec4 uRing;  // spread, sigma, alpha, unused
uniform vec4 uNear;  // y, sigma, alpha, spread
uniform vec4 uFar;   // y, sigma, alpha, spread
varying vec2 vUv;
vec4 erf4(vec4 x) {
  vec4 s = sign(x), a = abs(x);
  x = 1.0 + (0.278393 + (0.230389 + 0.078108 * (a * a)) * a) * a;
  x *= x;
  return s - s / (x * x);
}
float box(vec2 p, vec2 hs, float sigma) {
  vec4 q = vec4(p + hs, p - hs);
  vec4 i = 0.5 + 0.5 * erf4(q * (0.70710678 / max(sigma, 0.001)));
  return (i.x - i.z) * (i.y - i.w);
}
void main() {
  vec2 p = (vUv - 0.5) * 2.0 * uExtent;
  float ring = uRing.z * box(p, uHalf + uRing.x, uRing.y);
  float near = uNear.z * box(p + vec2(0.0, uNear.x), uHalf + uNear.w, uNear.y);
  float far = uFar.z * box(p + vec2(0.0, uFar.x), uHalf + uFar.w, uFar.y);
  float a = 1.0 - (1.0 - ring) * (1.0 - near) * (1.0 - far);
  // like box-shadow, nothing is drawn under the box itself
  a *= 1.0 - box(p, uHalf, 0.35);
  gl_FragColor = vec4(uColor, a * uOpacity);
}`;

type Tw = { t0: number; dur: number; on: boolean };
const off = (): Tw => ({ t0: 0, dur: 0, on: false });

/** every moving part of one round, as start times; the frame reads them */
type Motion = { enter: Tw; crack: Tw; pull: Tw; open: [Tw, Tw, Tw]; reduced: boolean; told: boolean };

// the entrance clock starts on the scene's first drawn frame (t0 -1), so
// the bake never eats into it
const fresh = (): Motion => {
  const r = reduced();
  return { enter: { t0: -1, dur: ms(r ? "--aff-dur-fade" : "--aff-dur-arrive"), on: true }, crack: off(), pull: off(), open: [off(), off(), off()], reduced: r, told: false };
};

function progress(tw: Tw, now: number) {
  if (!tw.on || tw.t0 < 0) return 0;
  if (tw.dur <= 0) return 1;
  return clamp01((now - tw.t0) / tw.dur);
}

type Size = { w: number; h: number; pad: number };

function CookieScene({ motionRef, aff, size, onDone }: { motionRef: RefObject<Motion | null>; aff: Affirmation; size: Size; onDone: () => void }) {
  const camera = useThree((st) => st.camera) as THREE.PerspectiveCamera;
  const view = useThree((st) => st.size);
  const invalidate = useThree((st) => st.invalidate);
  const { w, h } = size;

  // the system, read once
  const sys = useMemo(
    () => ({
      ease: curve("--aff-ease"),
      fade: ms("--aff-dur-fade"),
      depth: num("--aff-arrive-depth"),
      yaw: rad("--aff-enter-yaw"),
      pitch: rad("--aff-enter-pitch"),
      contactOpacity: num("--aff-contact-opacity"),
      tilt: rad("--aff-note-tilt"),
    }),
    [],
  );

  const geoL = useMemo(() => halfGeometry(-1), []);
  const geoR = useMemo(() => halfGeometry(1), []);
  const mat = useMemo(() => {
    const { map, bump } = bake();
    return new THREE.MeshPhysicalMaterial({
      map,
      bumpMap: bump,
      bumpScale: 1.4,
      roughness: 0.52,
      clearcoat: 0.22,
      clearcoatRoughness: 0.55,
      sheen: 0.35,
      sheenColor: new THREE.Color(token("--aff-dough-sheen")),
      sheenRoughness: 0.6,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
    });
  }, []);
  const contact = useMemo(
    () => new THREE.MeshBasicMaterial({ map: contactTexture(), transparent: true, depthWrite: false, opacity: 0, toneMapped: false }),
    [],
  );

  // the note: one geometry pair per cell, the inside and outside as textures
  const cells = useMemo(() => CELLS.map(({ r, c }) => cellGeometry(w, h, r, c)), [w, h]);
  const paper = useMemo(() => {
    const inside = document.createElement("canvas");
    inside.width = Math.round(w * 2);
    inside.height = Math.round(h * 2);
    const g = inside.getContext("2d")!;
    g.fillStyle = rgba("--aff-sheet", 1);
    g.fillRect(0, 0, inside.width, inside.height);
    const insideTex = new THREE.CanvasTexture(inside);
    insideTex.colorSpace = THREE.SRGBColorSpace;
    insideTex.anisotropy = 8;
    const front = CELLS.map(
      () => new THREE.MeshBasicMaterial({ map: insideTex, toneMapped: false, transparent: true, side: THREE.FrontSide }),
    );
    const back = new THREE.MeshBasicMaterial({ color: new THREE.Color(token("--aff-sheet-outside")), toneMapped: false, transparent: true, side: THREE.FrontSide });
    return { inside, insideTex, front, back };
  }, [w, h]);

  // print the inside, and crumple the outside, once the cookie has landed:
  // both are heavy, neither shows until it is cracked, and doing them while
  // it travels would stall the arrival
  const [landed, setLanded] = useState<Motion | null>(null);
  useEffect(() => {
    if (!landed || landed !== motionRef.current) return;
    let dead = false;
    const id = window.setTimeout(() => {
      paintSheet(paper.inside, aff, size, 2)
        .then(() => {
          if (dead) return;
          paper.insideTex.needsUpdate = true;
          invalidate();
        })
        .catch(() => {});
      const cv = crumpleCanvas(w, h);
      // each panel's edge, the faint line where the paper turns
      const g = cv.getContext("2d")!;
      g.strokeStyle = rgba("--aff-shade", 0.08);
      g.lineWidth = 1;
      for (const { r, c } of CELLS) g.strokeRect(c * w + 0.5, r * (h / 2) + 0.5, w - 1, h / 2 - 1);
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      paper.back.map?.dispose();
      paper.back.map = t;
      paper.back.color.set(1, 1, 1);
      paper.back.needsUpdate = true;
      invalidate();
    }, 0);
    return () => {
      dead = true;
      window.clearTimeout(id);
    };
  }, [landed, motionRef, paper, aff, size, w, h, invalidate]);

  useEffect(
    () => () => {
      paper.insideTex.dispose();
      paper.back.map?.dispose();
      paper.front.forEach((f) => f.dispose());
      paper.back.dispose();
      cells.forEach((c) => {
        c.front.dispose();
        c.back.dispose();
      });
    },
    [paper, cells],
  );

  const shadow = useMemo(() => {
    const [r, g, b] = rgb("--aff-shade");
    const px = (t: `--aff-${string}`) => num(t);
    return new THREE.ShaderMaterial({
      vertexShader: shadowVert,
      fragmentShader: shadowFrag,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uHalf: { value: new THREE.Vector2() },
        uExtent: { value: new THREE.Vector2() },
        uColor: { value: new THREE.Vector3(r / 255, g / 255, b / 255) },
        uOpacity: { value: 0 },
        uRing: { value: new THREE.Vector4(1, 0.35, px("--aff-shadow-ring-alpha"), 0) },
        uNear: { value: new THREE.Vector4(px("--aff-shadow-near-y"), px("--aff-shadow-near-blur") / 2, px("--aff-shadow-near-alpha"), 0) },
        uFar: { value: new THREE.Vector4(px("--aff-shadow-far-y"), px("--aff-shadow-far-blur") / 2, px("--aff-shadow-far-alpha"), px("--aff-shadow-far-spread")) },
      },
    });
  }, []);
  const margin = useMemo(() => num("--aff-shadow-far-y") + num("--aff-shadow-far-blur") * 1.5, []);

  const root = useRef<THREE.Group>(null);
  const L = useRef<THREE.Group>(null);
  const R = useRef<THREE.Group>(null);
  const pool = useRef<THREE.Mesh>(null);
  const note = useRef<THREE.Group>(null);
  const lean = useRef<THREE.Group>(null);
  const inner = useRef<THREE.Group>(null);
  const shade = useRef<THREE.Mesh>(null);
  const cellRefs = useRef<(THREE.Group | null)[]>([]);

  // scratch, so the frame allocates nothing
  const tmp = useMemo(
    () => ({
      M: new THREE.Matrix4(),
      A: new THREE.Matrix4(),
      B: new THREE.Matrix4(),
      Rm: new THREE.Matrix4(),
      Z: new THREE.Matrix4(),
      slot: new THREE.Matrix4(),
      p0: new THREE.Vector3(),
      q0: new THREE.Quaternion(),
      s0: new THREE.Vector3(),
      p1: new THREE.Vector3(),
      fwd: new THREE.Vector3(),
      sp: new THREE.Vector3(),
      sq: new THREE.Quaternion(),
      ss: new THREE.Vector3(),
    }),
    [],
  );

  // the frame mutates three objects every tick; it reaches them through a ref
  const live = useRef<{ mat: typeof mat; contact: typeof contact; paper: typeof paper; shadow: typeof shadow; tmp: typeof tmp } | null>(null);
  useEffect(() => {
    live.current = { mat, contact, paper, shadow, tmp };
    invalidate();
  }, [mat, contact, paper, shadow, tmp, invalidate]);

  useFrame(() => {
    const mo = motionRef.current;
    const lv = live.current;
    // not wired yet on the very first frames: ask again, so the arrival
    // never waits for a tap
    if (!mo || !lv || !root.current || !L.current || !R.current || !note.current || !lean.current || !inner.current || !shade.current) return invalidate();
    const now = performance.now();
    if (mo.enter.t0 < 0) mo.enter.t0 = now;
    const rm = mo.reduced;
    const ease = sys.ease;

    // the arrival: one move on her curve; opacity over --aff-dur-fade
    const kE = progress(mo.enter, now);
    if (kE >= 1 && landed !== mo) setLanded(mo);
    const E = rm ? 1 : ease(kE);
    const O = rm ? kE : ease(clamp01((now - mo.enter.t0) / sys.fade));
    // the crack, the pull, and each fold, in tap order
    const e = rm ? progress(mo.crack, now) : ease(progress(mo.crack, now));
    const kP = progress(mo.pull, now);
    const p = rm ? kP : ease(kP);
    const f = mo.open.map((t) => (rm ? progress(t, now) : ease(progress(t, now))));
    const P = f[0] + f[1] + f[2];

    // world units per px where the cookie sits and where the note ends
    const tan = Math.tan(((camera.fov / 2) * Math.PI) / 180);
    const atNote = (2 * D * tan) / view.height;

    const rt = root.current;
    // the arrival: it comes to you down the line of sight, from far enough
    // back to read at a quarter of its size; perspective does the growing
    camera.getWorldDirection(lv.tmp.fwd);
    const travel = sys.depth * camera.position.length() * (1 - E);
    rt.position.set(0, 0.05, 0).addScaledVector(lv.tmp.fwd, travel);
    rt.rotation.set(sys.pitch * (1 - E), sys.yaw * (1 - E), 0);
    // reduced motion: the cookie fades as the note fades in, nothing travels
    const away = rm ? 0 : p;
    lv.mat.opacity = O * (rm ? 1 - p : 1);
    for (const [g, sd] of [
      [L.current, -1],
      [R.current, 1],
    ] as const) {
      // part at the break, then fall back and away as the note comes forward
      g.position.set(sd * (0.46 * e + 0.9 * away), -0.04 * e - 2.2 * away, -0.05 * e - 0.5 * away);
      g.rotation.set(0.1 * e + 0.5 * away, sd * 0.32 * e, -sd * (0.3 * e + 0.4 * away));
      g.visible = away < 1 && lv.mat.opacity > 0;
    }
    if (pool.current) {
      lv.contact.opacity = sys.contactOpacity * E * O * (1 - p);
      // the pool of shade arrives with it, and widens as the halves part
      pool.current.position.set(0, -0.42, 0).addScaledVector(lv.tmp.fwd, travel);
      pool.current.scale.set(1 + 0.6 * e, 1, 1);
      pool.current.visible = lv.contact.opacity > 0;
    }

    // the note: hidden in the cookie until it cracks
    const n = note.current;
    n.visible = mo.crack.on;
    if (n.visible) {
      rt.updateMatrixWorld(true);
      // where it sits between the halves, rising as they part
      lv.tmp.sp.set(0, lerp(SLOT_Y0, SLOT_Y1, e), SLOT_Z);
      lv.tmp.sq.identity();
      lv.tmp.ss.setScalar(SLOT_W / (w / 2));
      lv.tmp.slot.compose(lv.tmp.sp, lv.tmp.sq, lv.tmp.ss).premultiply(rt.matrixWorld);
      lv.tmp.slot.decompose(lv.tmp.p0, lv.tmp.q0, lv.tmp.s0);
      // where it ends: square to the eye, centred, at its true px size
      camera.getWorldDirection(lv.tmp.fwd);
      lv.tmp.p1.copy(camera.position).addScaledVector(lv.tmp.fwd, D);
      // reduced motion: out of the cookie at the midpoint, faded through
      const t = rm ? (kP < 0.5 ? 0 : 1) : p;
      n.position.lerpVectors(lv.tmp.p0, lv.tmp.p1, t);
      n.quaternion.slerpQuaternions(lv.tmp.q0, camera.quaternion, t);
      n.scale.setScalar(lerp(lv.tmp.s0.x, atNote, t));
      const fade = rm && mo.pull.on ? Math.abs(1 - 2 * kP) : 1;
      for (let i = 0; i < lv.paper.front.length; i++) lv.paper.front[i].opacity = fade;
      lv.paper.back.opacity = fade;

      // leaning back on the table while closed, square once open
      lean.current.rotation.x = -sys.tilt * (1 - P / 3);
      const [vx, vy] = visibleAt(w, h, P);
      inner.current.position.set(-vx, vy, 0);

      // the one shadow, once the note is out, under the paper that lies
      // flat: a swinging flap covers the new ground only as it comes down
      // (cos of its angle), so the shadow never frames an empty patch
      const flat = f.reduce((sum, v) => sum + Math.max(0, -Math.cos(Math.PI * v)), 0);
      const [sx, sy, sw, shh] = visibleAt(w, h, flat);
      const sh = shade.current;
      sh.position.set(sx, -sy, -1);
      sh.scale.set(sw + 2 * margin, shh + 2 * margin, 1);
      lv.shadow.uniforms.uHalf.value.set(sw / 2, shh / 2);
      lv.shadow.uniforms.uExtent.value.set(sw / 2 + margin, shh / 2 + margin);
      lv.shadow.uniforms.uOpacity.value = t * fade;

      // every cell carries the folds that moved it, last fold outermost
      const ang = [0, 1, 2].map((i) => 180 * (1 - f[2 - i]));
      const cw = w / 2;
      const ch = h / 4;
      CELLS.forEach(({ r, c }, i) => {
        const g = cellRefs.current[i];
        if (!g) return;
        const M = lv.tmp.M.identity();
        let dark = 0;
        for (let k = 2; k >= 0; k--) {
          const fd = FOLDS[k];
          if (!fd.moves(r, c)) continue;
          const a = ang[k];
          const at = fd.at(w, h);
          const z = -(2 * THICK[k] + 1) * EPS * (a / 180);
          const rr = (a * Math.PI) / 180;
          if (fd.axis === "x") {
            lv.tmp.A.makeTranslation(0, -at, 0);
            lv.tmp.Rm.makeRotationX(-fd.sign * rr);
            lv.tmp.B.makeTranslation(0, at, 0);
          } else {
            lv.tmp.A.makeTranslation(at, 0, 0);
            lv.tmp.Rm.makeRotationY(fd.sign * rr);
            lv.tmp.B.makeTranslation(-at, 0, 0);
          }
          lv.tmp.Z.makeTranslation(0, 0, z);
          M.multiply(lv.tmp.A).multiply(lv.tmp.Rm).multiply(lv.tmp.B).multiply(lv.tmp.Z);
          dark += Math.sin(rr) * 0.2;
        }
        M.multiply(lv.tmp.A.makeTranslation(c * cw, -r * ch, 0));
        g.matrix.copy(M);
        g.matrixWorldNeedsUpdate = true;
        lv.paper.front[i].color.setRGB(1 - dark, 1 - dark, 1 - dark, THREE.SRGBColorSpace);
      });
    }

    // dead still once the last fold lands
    const last = mo.open[2];
    if (!mo.told && last.on && progress(last, now) >= 1) {
      mo.told = true;
      onDone();
    }
    const moving = [mo.enter, mo.crack, mo.pull, ...mo.open].some((tw) => tw.on && (tw.t0 < 0 || progress(tw, now) < 1));
    if (moving) invalidate();
  });

  const orient = [0.12, -0.32, 0] as const;

  return (
    <>
      <ambientLight intensity={0.35} />
      <hemisphereLight args={[token("--aff-light-sky"), token("--aff-light-floor"), 0.7]} />
      <directionalLight position={[-2.6, 3.4, 4]} intensity={2.4} color={token("--aff-light-key")} />
      <directionalLight position={[3, -0.6, 2.2]} intensity={0.55} color={token("--aff-light-fill")} />
      <group ref={root}>
        <group ref={L}>
          <group rotation={orient}>
            <mesh geometry={geoL} material={mat} />
          </group>
        </group>
        <group ref={R}>
          <group rotation={orient}>
            <mesh geometry={geoR} material={mat} />
          </group>
        </group>
      </group>
      <mesh ref={pool} position={[0, -0.42, 0]} rotation={[-Math.PI / 2, 0, 0]} material={contact}>
        <planeGeometry args={[1.7, 0.75]} />
      </mesh>
      <group ref={note} visible={false}>
        <group ref={lean}>
          <group ref={inner}>
            <mesh ref={shade} material={shadow}>
              <planeGeometry args={[1, 1]} />
            </mesh>
            {cells.map((g, i) => (
              <group
                key={i}
                matrixAutoUpdate={false}
                ref={(el) => {
                  cellRefs.current[i] = el;
                }}
              >
                <mesh geometry={g.front} material={paper.front[i]} />
                <mesh geometry={g.back} material={paper.back} />
              </group>
            ))}
          </group>
        </group>
      </group>
    </>
  );
}

type Phase = "whole" | "cracked" | "pulled";

type CookieProps = {
  /** which direction number the switcher marks */
  n?: 1 | 6;
};

export default function Cookie({ n = 1 }: CookieProps) {
  const aff = useToday();
  const vp = useViewport();
  const [phase, setPhase] = useState<Phase>("whole");
  const [opened, setOpened] = useState(0);
  const [done, setDone] = useState(false);
  const motion = useRef<Motion>(null);
  const kick = useRef<() => void>(() => {});
  const size = vp.w ? noteSize(aff, vp) : null;

  useEffect(() => {
    motion.current = fresh();
    kick.current();
  }, []);

  // one tap, one answer, started on the press itself
  const act = () => {
    const m = motion.current;
    if (!m || done) return;
    const now = performance.now();
    const r = m.reduced;
    if (!m.crack.on) {
      m.crack = { t0: now, dur: r ? 0 : ms("--aff-dur-quick"), on: true };
      setPhase("cracked");
    } else if (!m.pull.on) {
      m.pull = { t0: now, dur: ms(r ? "--aff-dur-fade" : "--aff-dur-delight"), on: true };
      setPhase("pulled");
    } else {
      const i = m.open.findIndex((t) => !t.on);
      if (i < 0) return;
      m.open[i] = { t0: now, dur: r ? 0 : ms("--aff-dur-delight"), on: true };
      setOpened(i + 1);
    }
    kick.current();
  };

  const hint = phase === "whole" ? "Tap to crack it open" : phase === "cracked" ? "Pull the slip" : unfoldHint(opened);
  const label = done ? aff.alt : phase === "whole" ? "Crack the cookie" : phase === "cracked" ? "Pull the slip" : "Unfold the note";

  return (
    <Shell
      n={n}
      hint={hint}
      done={done}
      onAgain={() => {
        motion.current = fresh();
        setPhase("whole");
        setOpened(0);
        setDone(false);
        kick.current();
      }}
    >
      <div className={s.wrap}>
        <div className={s.canvas}>
          <Canvas
            frameloop="demand"
            dpr={[1, 2]}
            camera={{ fov: FOV, position: EYE.toArray(), near: 0.1, far: 50 }}
            onCreated={({ camera, invalidate }) => {
              camera.lookAt(0, 0, 0);
              kick.current = () => invalidate();
            }}
            gl={{ antialias: true, alpha: true }}
          >
            {size && <CookieScene motionRef={motion} aff={aff} size={size} onDone={() => setDone(true)} />}
          </Canvas>
        </div>
        <button
          type="button"
          className={s.hit}
          aria-label={label}
          aria-disabled={done || undefined}
          data-done={done ? "" : undefined}
          onPointerDown={(e) => {
            if (e.button === 0) act();
          }}
          onClick={(e) => {
            // keyboard presses arrive as clicks with no pointer behind them
            if (e.detail === 0) act();
          }}
        />
      </div>
    </Shell>
  );
}
