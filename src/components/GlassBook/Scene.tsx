"use client";

import { Environment, Lightformer } from "@react-three/drei";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { inkPlane, loadFonts, pageFamily, softPlane, type InkLine, type InkPlane } from "./ink";

export const WALL = "#4a4845";
const INK = "#14171B";

/* the book, in its own frame: x across (spine at 0), y up the page, z out of the page */
const W = 1.5; // sheet width
const H = 2.0; // sheet height
const G = 0.05; // spine gap between the spine line and a sheet's inner edge
const COVER_T = 0.09;
const PAGE_T = 0.05;
const GAP = 0.003; // air between stacked sheets
const TILT = (30 * Math.PI) / 180; // lectern slope from flat
const BOOK_POS = new THREE.Vector3(0, 1.42, 0.15);
/* framing: the closed book sits in the middle of the frame; as the cover
 * opens the view follows it across to the spine, so the spread is balanced.
 * It is tied to the cover's angle, so it only moves while the cover does */
const AIM_CLOSED = new THREE.Vector3(G + W / 2, 1.6, 0.28);
const AIM_OPEN = new THREE.Vector3(0, 1.6, 0.28);
const CAM_OFFSET = new THREE.Vector3(1.3, 2.9, 8.6);
export const CAM_FOV = 28;
const FIT_W = 3.7; // world width a narrow screen always holds: the open spread plus air

/* page turns on her ease-out. Over 700 ms the curve covers 90% of the arc in
 * the first 245 ms, so a tap answers at UI speed, and the last tenth lays the
 * heavy sheet down over the remaining ~450 ms, her closing beat */
const TURN_MS = 700;
const MIN_TURN_MS = 200;
const EASE_START = 0.8 / 0.2; // the curve's opening slope, its start speed over its average

const M = 0.17; // inner margin for type
const LINES = [
  "Every page is glass,",
  "so you read them all",
  "at once. Each line",
  "sits on its own sheet",
  "and lets its shadow",
  "fall on the next.",
];

type Sheet = { t: number; etch: boolean; ink: InkLine[] };
const SHEETS: Sheet[] = [
  { t: COVER_T, etch: true, ink: [{ text: "Glass book", size: 0.17, weight: 700, x: M, y: 0.26 }] },
  ...LINES.map((text, i) => ({
    t: PAGE_T,
    etch: false,
    ink: [{ text, size: 0.078, weight: 600, x: M, y: 0.66 + i * 0.118 }],
  })),
  { t: COVER_T, etch: false, ink: [] },
];
const N = SHEETS.length;

/* one sun: the key light, and where its shadows fall across a page */
const SUN = new THREE.Vector3(-2.9, 8.4, 1.9);
const SUN_AIM = new THREE.Vector3(0, 1.1, 0.1);
const SUN_IN_BOOK = SUN.clone()
  .sub(SUN_AIM)
  .normalize()
  .applyEuler(new THREE.Euler(Math.PI / 2 - TILT, 0, 0));

/* a frosted etch scatters light rather than blocking it, so it drops one soft,
 * light shadow on the sheet below, where the sun puts it */
const ETCH_SHADE = 0.2;
const ETCH_BLUR = 0.012;
const ETCH_LIFT = 0.35; // radians of lift over which that shadow leaves the page

/* pivot heights: resting on the right, everything after a sheet lies under it;
 * resting on the left, everything before it does */
const CR = SHEETS.map((s, i) => SHEETS.slice(i + 1).reduce((a, b) => a + b.t + GAP, 0) + s.t / 2);
const CL = SHEETS.map((s, i) => SHEETS.slice(0, i).reduce((a, b) => a + b.t + GAP, 0) + s.t / 2);
const STACK = SHEETS.reduce((a, b) => a + b.t + GAP, 0);

/* wire stitches, after the wire-stitched acrylic book: three evenly spaced
 * groups of three, each one fine wire woven through every sheet at the spine */
const STITCH_Y = [0.66, 0, -0.66].flatMap((c) => [c + 0.055, c, c - 0.055]);
const HOLE_X = G + 0.018; // hole centre, measured from the spine line
const SPINE_X = G + 0.006; // where the wire turns between two sheets, a shallow wave
const WIRE_R = 0.003;
const WIRE_SEG = (2 * N + 4) * 6;

/** the path of one stitch for the sheets' current angles and pivots */
function stitchCurve(y: number, th: Float64Array, pz: Float64Array) {
  const pts: THREE.Vector3[] = [];
  const at = (i: number, x: number, z: number) => {
    const c = Math.cos(th[i]);
    const s = Math.sin(th[i]);
    pts.push(new THREE.Vector3(x * c - z * s, y, pz[i] + x * s + z * c));
  };
  const t0 = SHEETS[0].t / 2 + WIRE_R;
  const tn = SHEETS[N - 1].t / 2 + WIRE_R;
  at(0, HOLE_X + 0.035, t0);
  at(0, HOLE_X, t0);
  for (let i = 0; i < N; i++) {
    at(i, HOLE_X, 0);
    if (i < N - 1) pts.push(new THREE.Vector3(SPINE_X, y, (pz[i] + pz[i + 1]) / 2));
  }
  at(N - 1, HOLE_X, -tn);
  at(N - 1, HOLE_X + 0.035, -tn);
  return new THREE.CatmullRomCurve3(pts, false, "centripetal");
}

/** cubic-bezier(0.2, 0.8, 0.1, 1) */
const EASE = (() => {
  const [x1, y1, x2, y2] = [0.2, 0.8, 0.1, 1];
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  return (x: number) => {
    let t = x;
    for (let i = 0; i < 8; i++) {
      const err = ((ax * t + bx) * t + cx) * t - x;
      const d = (3 * ax * t + 2 * bx) * t + cx;
      if (Math.abs(d) < 1e-6) break;
      t = Math.min(1, Math.max(0, t - err / d));
    }
    return ((ay * t + by) * t + cy) * t;
  };
})();

function setCursor(el: HTMLElement, c: string) {
  el.style.cursor = c;
}

type Tween = { from: number; to: number; start: number; dur: number };
type Drag = {
  idx: number;
  forward: boolean;
  r: number; // radius of the grabbed point from the spine
  lx: number; // where it was grabbed, across the book
  x0: number;
  y0: number;
  moved: boolean;
  v: number; // angular speed, radians per ms
  t: number;
};

/** floor that curves up into a back wall, so the glass has something to bend.
 * Oefner's studio sweep: a lit floor pool in front of the stand, a grey wall
 * deepening upward. The floor behind the book stays a light grey, not paper
 * white, so clear glass, white frost and pale edges all have a value to read on */
function cyclorama() {
  const prof: [number, number][] = [];
  for (let i = 0; i <= 12; i++) prof.push([9 - i, 0]);
  const R = 3, zc = -3;
  for (let i = 1; i <= 16; i++) {
    const a = (i / 16) * (Math.PI / 2);
    prof.push([zc - Math.sin(a) * R, R - Math.cos(a) * R]);
  }
  for (let i = 1; i <= 6; i++) prof.push([zc - R, R + i * 1.5]);
  const X = 16, COLS = 32;
  const floorDim = new THREE.Color("#a6a4a0");
  const floorLit = new THREE.Color("#d6d4d0");
  const wallLow = new THREE.Color("#8c8a86");
  const wallHigh = new THREE.Color(WALL);
  const c = new THREE.Color();
  const w = new THREE.Color();
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  prof.forEach(([z, y]) => {
    for (let k = 0; k <= COLS; k++) {
      const x = -X + (2 * X * k) / COLS;
      pos.push(x, y, z);
      const pool = Math.exp(-(x * x + (z - 1.6) * (z - 1.6)) / (2 * 3.4 * 3.4));
      c.copy(floorDim).lerp(floorLit, pool);
      w.copy(wallLow).lerp(wallHigh, THREE.MathUtils.smoothstep(y, 3, 9));
      c.lerp(w, THREE.MathUtils.smoothstep(y, 0.2, 3.4));
      col.push(c.r, c.g, c.b);
    }
  });
  const row = COLS + 1;
  for (let j = 0; j < prof.length - 1; j++) {
    for (let k = 0; k < COLS; k++) {
      const a = j * row + k, b = a + 1, cc = a + row, d = cc + 1;
      idx.push(a, b, cc, b, d, cc);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** a sheet's edge seen end-on: dark teal at both faces, pale seafoam through
 * the middle, so stacked sheets read as separate lines */
function edgeMaterial(axis: "u" | "v") {
  const n = 64;
  const c = document.createElement("canvas");
  c.width = axis === "u" ? n : 1;
  c.height = axis === "u" ? 1 : n;
  const ctx = c.getContext("2d")!;
  const g = axis === "u" ? ctx.createLinearGradient(0, 0, n, 0) : ctx.createLinearGradient(0, 0, 0, n);
  g.addColorStop(0, "#1f7d6b");
  g.addColorStop(0.14, "#4fbba3");
  g.addColorStop(0.3, "#bfeee2");
  g.addColorStop(0.5, "#8fdcc8");
  g.addColorStop(0.86, "#4fbba3");
  g.addColorStop(1, "#1f7d6b");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, c.width, c.height);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map,
    emissiveMap: map,
    emissive: "#ffffff",
    emissiveIntensity: 0.22,
    roughness: 0.14,
  });
}

function finGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-0.9, 0);
  s.lineTo(0.9, 0);
  s.lineTo(0, 0.78);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false });
  g.translate(0, 0, -0.025);
  return g;
}

export default function Scene({ variant }: { variant: "full" | "embed" }) {
  const { camera, gl, size, invalidate } = useThree();
  const book = useRef<THREE.Group>(null);
  const items = useRef<(THREE.Group | null)[]>([]);
  const light = useRef<THREE.DirectionalLight>(null);
  const theta = useRef(new Float64Array(N));
  const pivots = useRef(new Float64Array(N));
  const drawn = useRef(new Float64Array(N));
  const stitched = useRef(false);
  const wires = useRef<(THREE.Mesh | null)[]>([]);
  const distance = useRef(1);
  const aimed = useRef(-1);
  const reduce = useRef(false);
  const side = useRef(new Int8Array(N));
  const tweens = useRef<(Tween | null)[]>(Array(N).fill(null));
  const drag = useRef<Drag | null>(null);
  const [inks, setInks] = useState<InkPlane[][] | null>(null);

  /* type is drawn once the page face has loaded */
  useEffect(() => {
    let alive = true;
    const family = pageFamily();
    loadFonts(family, [600, 700]).then(() => {
      if (!alive) return;
      const an = Math.min(8, gl.capabilities.getMaxAnisotropy());
      setInks(SHEETS.map((s) => s.ink.map((l) => inkPlane(l, family, an))));
    });
    return () => {
      alive = false;
    };
  }, [gl]);
  useEffect(() => {
    invalidate();
    return () => inks?.forEach((a) => a.forEach((p) => p.texture.dispose()));
  }, [inks, invalidate]);

  /* narrow screens step the camera back until the open spread fits */
  useLayoutEffect(() => {
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(CAM_FOV / 2)) * (size.width / size.height));
    distance.current = Math.max(1, FIT_W / 2 / Math.tan(half) / CAM_OFFSET.length());
    aimed.current = -1;
    invalidate();
  }, [size.width, size.height, invalidate]);

  const aim = useMemo(() => new THREE.Vector3(), []);
  const frame = useCallback(
    (f: number) => {
      if (f === aimed.current) return;
      aimed.current = f;
      aim.lerpVectors(AIM_CLOSED, AIM_OPEN, f);
      camera.position.copy(aim).addScaledVector(CAM_OFFSET, distance.current);
      camera.lookAt(aim);
      camera.updateMatrixWorld();
    },
    [aim, camera],
  );

  useLayoutEffect(() => {
    const l = light.current;
    if (!l) return;
    l.target.position.copy(SUN_AIM);
    l.target.updateMatrixWorld();
    l.shadow.intensity = 0.62;
    invalidate();
  }, [invalidate]);

  const geo = useMemo(() => {
    const box = new Map<number, THREE.BoxGeometry>();
    for (const t of [COVER_T, PAGE_T]) box.set(t, new THREE.BoxGeometry(W, H, t));
    return {
      box,
      sheet: new THREE.PlaneGeometry(W, H),
      unit: new THREE.PlaneGeometry(1, 1),
      cyc: cyclorama(),
      fin: finGeometry(),
    };
  }, []);

  const mat = useMemo(() => {
    const glass = (t: number) =>
      new THREE.MeshPhysicalMaterial({
        color: "#ffffff",
        transmission: 1,
        roughness: 0.035,
        ior: 1.5,
        thickness: t,
        attenuationColor: new THREE.Color("#7fd3bf"),
        attenuationDistance: 3,
        specularIntensity: 1,
        depthWrite: false,
      });
    const acrylic = new THREE.MeshPhysicalMaterial({
      color: "#ffffff",
      transmission: 1,
      roughness: 0.1,
      ior: 1.49,
      thickness: 0.25,
      attenuationColor: new THREE.Color("#b9cfd3"),
      attenuationDistance: 0.7,
      specularIntensity: 1,
    });
    const acrylicEdge = new THREE.MeshStandardMaterial({ color: "#b8c3c6", roughness: 0.18 });
    return {
      face: new Map([
        [COVER_T, glass(COVER_T)],
        [PAGE_T, glass(PAGE_T)],
      ]),
      /* the long path through a sheet's edge is where glass shows its green */
      edgeX: edgeMaterial("u"),
      edgeY: edgeMaterial("v"),
      shadow: new THREE.ShadowMaterial({ opacity: 0.16, depthWrite: false }),
      metal: new THREE.MeshStandardMaterial({ color: "#d4d8dc", metalness: 1, roughness: 0.28 }),
      acrylic,
      /* cut acrylic: clear faces, polished edges that catch the light as a thin line */
      plate: [acrylicEdge, acrylicEdge, acrylicEdge, acrylicEdge, acrylic, acrylic],
      ledge: [acrylicEdge, acrylicEdge, acrylic, acrylic, acrylicEdge, acrylicEdge],
      fin: [acrylic, acrylicEdge],
      acrylicEdge,
      paper: new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.95, envMapIntensity: 0.15 }),
    };
  }, []);

  const inkMats = useMemo(
    () =>
      inks?.map((planes, i) =>
        planes.map(
          (p) =>
            new THREE.MeshStandardMaterial({
              map: p.texture,
              alphaTest: 0.45,
              /* the etch is frosted glass: lighter than the clear sheet, matte,
               * and solid enough to drop a soft shadow on the page below */
              color: SHEETS[i].etch ? "#ffffff" : INK,
              roughness: SHEETS[i].etch ? 1 : 0.55,
              emissive: SHEETS[i].etch ? "#ffffff" : "#000000",
              emissiveIntensity: SHEETS[i].etch ? 0.4 : 0,
              emissiveMap: SHEETS[i].etch ? p.texture : null,
              transparent: SHEETS[i].etch,
              opacity: SHEETS[i].etch ? 0.92 : 1,
              side: THREE.DoubleSide,
            }),
        ),
      ) ?? null,
    [inks],
  );
  useEffect(() => () => inkMats?.forEach((a) => a.forEach((m) => m.dispose())), [inkMats]);

  const shades = useMemo(
    () =>
      inks?.map((planes, i) =>
        SHEETS[i].etch
          ? planes.map((p) => {
              const plane = softPlane(p, ETCH_BLUR);
              const h = SHEETS[i].t + GAP;
              return {
                plane,
                dx: (-h * SUN_IN_BOOK.x) / SUN_IN_BOOK.z,
                dy: (-h * SUN_IN_BOOK.y) / SUN_IN_BOOK.z,
                material: new THREE.MeshBasicMaterial({
                  map: plane.texture,
                  color: INK,
                  transparent: true,
                  opacity: ETCH_SHADE,
                  depthWrite: false,
                }),
              };
            })
          : [],
      ) ?? null,
    [inks],
  );
  const shadesNow = useRef(shades);
  useEffect(() => {
    shadesNow.current = shades;
    return () =>
      shades?.forEach((a) =>
        a.forEach((x) => {
          x.material.dispose();
          x.plane.texture.dispose();
        }),
      );
  }, [shades]);

  useEffect(
    () => () => {
      Object.values(geo).forEach((g) => {
        if (g instanceof Map) g.forEach((x) => x.dispose());
        else g.dispose();
      });
      mat.face.forEach((m) => m.dispose());
      wires.current.forEach((w) => w?.geometry.dispose());
      [mat.edgeX, mat.edgeY, mat.shadow, mat.metal, mat.acrylic, mat.acrylicEdge, mat.paper].forEach((m) => {
        (m as THREE.MeshStandardMaterial).map?.dispose();
        m.dispose();
      });
    },
    [geo, mat],
  );

  /* turning: each sheet rotates about the spine, its pivot rising or sinking
   * between the two stacks as it goes */
  const place = useCallback(() => {
    const th = theta.current;
    const pz = pivots.current;
    for (let i = 1; i < N; i++) if (th[i] > th[i - 1]) th[i] = th[i - 1];
    let changed = false;
    for (let i = 0; i < N; i++) {
      const m = (1 - Math.cos(th[i])) / 2;
      pz[i] = CR[i] + (CL[i] - CR[i]) * m;
      if (th[i] !== drawn.current[i]) changed = true;
      drawn.current[i] = th[i];
      const g = items.current[i];
      if (!g) continue;
      g.rotation.y = -th[i];
      g.position.z = pz[i];
    }
    /* reduced motion: the view settles once the cover lands, it never drifts */
    const open = (1 - Math.cos(th[0])) / 2;
    if (!reduce.current) frame(open);
    else if (!drag.current) frame(Math.round(open));
    shadesNow.current?.forEach((a, i) => {
      const k = THREE.MathUtils.clamp(1 - th[i] / ETCH_LIFT, 0, 1);
      a.forEach((x) => {
        x.material.opacity = ETCH_SHADE * k;
        x.material.visible = k > 0;
      });
    });
    if (!changed && stitched.current) return;
    stitched.current = true;
    STITCH_Y.forEach((y, k) => {
      const w = wires.current[k];
      if (!w) return;
      w.geometry.dispose();
      w.geometry = new THREE.TubeGeometry(stitchCurve(y, th, pz), WIRE_SEG, WIRE_R, 6, false);
    });
  }, [frame]);

  useFrame(() => {
    const now = performance.now();
    let active = false;
    tweens.current.forEach((tw, i) => {
      if (!tw) return;
      const p = Math.min(1, (now - tw.start) / tw.dur);
      theta.current[i] = tw.from + (tw.to - tw.from) * EASE(p);
      if (p >= 1) tweens.current[i] = null;
      else active = true;
    });
    place();
    if (active) invalidate();
  });

  /* a released sheet leaves the finger at the speed it was moving: the turn is
   * shortened until the curve's opening speed matches the release, never
   * lengthened past the standard turn. Reduced motion lands it at once */
  const turn = useCallback(
    (i: number, to: number, v = 0) => {
      const from = theta.current[i];
      const span = Math.abs(to - from);
      if (reduce.current || span < 1e-4) {
        theta.current[i] = to;
        tweens.current[i] = null;
        invalidate();
        return;
      }
      let dur = Math.max(MIN_TURN_MS, (TURN_MS * span) / Math.PI);
      const toward = v * Math.sign(to - from);
      if (toward > 0) dur = THREE.MathUtils.clamp((EASE_START * span) / toward, MIN_TURN_MS, dur);
      tweens.current[i] = { from, to, start: performance.now(), dur };
      invalidate();
    },
    [invalidate],
  );

  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      reduce.current = q.matches;
      aimed.current = -1;
      invalidate();
    };
    sync();
    q.addEventListener("change", sync);
    return () => q.removeEventListener("change", sync);
  }, [invalidate]);

  /* pointer onto the book's mid plane, in book coordinates */
  const ray = useMemo(() => new THREE.Raycaster(), []);
  const plane = useMemo(() => new THREE.Plane(), []);
  const toBook = useCallback(
    (clientX: number, clientY: number) => {
      const b = book.current;
      if (!b) return null;
      const rect = gl.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      ray.setFromCamera(ndc, camera);
      b.updateMatrixWorld();
      const n = new THREE.Vector3(0, 0, 1).transformDirection(b.matrixWorld);
      const o = new THREE.Vector3(0, 0, STACK / 2).applyMatrix4(b.matrixWorld);
      plane.setFromNormalAndCoplanarPoint(n, o);
      const hit = ray.ray.intersectPlane(plane, new THREE.Vector3());
      return hit ? b.worldToLocal(hit) : null;
    },
    [camera, gl, plane, ray],
  );

  /* a press picks the top sheet on that side; dragging carries its free edge
   * with the pointer, a tap or a release turns it the rest of the way */
  const detach = useRef<(() => void) | null>(null);
  useEffect(() => () => detach.current?.(), []);

  const onDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (drag.current || !book.current) return;
      e.stopPropagation();
      const local = book.current.worldToLocal(e.point.clone());
      const k = side.current.reduce((a, s) => a + s, 0);
      let idx: number;
      let forward: boolean;
      if (local.x >= 0) {
        if (k >= N - 1) return; // the back cover stays down
        idx = k;
        forward = true;
      } else {
        if (k <= 0) return;
        idx = k - 1;
        forward = false;
      }
      side.current[idx] = forward ? 1 : 0;
      const lx = toBook(e.nativeEvent.clientX, e.nativeEvent.clientY)?.x ?? local.x;
      const d: Drag = {
        idx,
        forward,
        r: Math.max(Math.abs(lx), 0.5),
        lx,
        x0: e.nativeEvent.clientX,
        y0: e.nativeEvent.clientY,
        moved: false,
        v: 0,
        t: performance.now(),
      };
      drag.current = d;
      setCursor(gl.domElement, "grabbing");

      const move = (ev: PointerEvent) => {
        if (!d.moved && Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) < 6) return;
        d.moved = true;
        tweens.current[d.idx] = null;
        const before = theta.current[d.idx];
        /* the grabbed point moves exactly as far as the pointer, from where it
         * was grabbed, so nothing jumps on the first move. The view follows the
         * cover, so the cover is solved again in the new view until it sits
         * under the pointer */
        const passes = d.idx === 0 && !reduce.current ? 4 : 1;
        for (let n = 0; n < passes; n++) {
          const p = toBook(ev.clientX, ev.clientY);
          if (!p) return;
          const edge = (d.forward ? d.r : -d.r) + p.x - d.lx;
          theta.current[d.idx] = Math.acos(THREE.MathUtils.clamp(edge / d.r, -1, 1));
          if (passes > 1) frame((1 - Math.cos(theta.current[0])) / 2);
        }
        const now = performance.now();
        const v = (theta.current[d.idx] - before) / Math.max(1, now - d.t);
        d.v = d.v * 0.4 + v * 0.6;
        d.t = now;
        invalidate();
      };
      const up = () => {
        off();
        drag.current = null;
        setCursor(gl.domElement, "grab");
        const v = performance.now() - d.t > 80 ? 0 : d.v; // a held pointer has no fling
        let to: number;
        if (!d.moved) to = d.forward ? Math.PI : 0;
        else to = theta.current[d.idx] + v * 160 > Math.PI / 2 ? Math.PI : 0;
        side.current[d.idx] = to > 0 ? 1 : 0;
        turn(d.idx, to, d.moved ? v : 0);
      };
      const off = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
        detach.current = null;
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
      detach.current = off;
    },
    [frame, gl, invalidate, toBook, turn],
  );

  /* the rest plate sits inside the book's outline, as on Oefner's stand, so
   * past the book only its thin polished edge shows */
  const plateW = 2 * (G + W) - 0.24;
  const plateH = H - 0.3;
  const plateY = -H / 2 - 0.08 + plateH / 2;
  const plateZ = -0.032;
  const plateWorld = BOOK_POS.clone().add(
    new THREE.Vector3(0, plateY, plateZ).applyEuler(new THREE.Euler(TILT - Math.PI / 2, 0, 0)),
  );
  const postH = plateWorld.y - 0.02;

  return (
    <>
      <color attach="background" args={[WALL]} />
      <Environment resolution={256} frames={1}>
        <color attach="background" args={["#cfcdc9"]} />
        <Lightformer form="rect" intensity={2.2} position={[0, 6, 1]} rotation-x={Math.PI / 2} scale={[10, 4, 1]} />
        <Lightformer form="rect" intensity={1.6} position={[-6, 2.5, 1]} rotation-y={Math.PI / 2} scale={[4, 7, 1]} />
        <Lightformer form="rect" intensity={0.9} position={[6, 2, -1]} rotation-y={-Math.PI / 2} scale={[3, 6, 1]} />
      </Environment>

      <hemisphereLight args={["#ffffff", "#d8d4cc", 0.55]} />
      <directionalLight
        ref={light}
        position={SUN}
        intensity={2.3}
        castShadow
        shadow-mapSize={variant === "embed" ? [1024, 1024] : [2048, 2048]}
        shadow-camera-left={-3.4}
        shadow-camera-right={3.4}
        shadow-camera-top={3.4}
        shadow-camera-bottom={-3.4}
        shadow-camera-near={1}
        shadow-camera-far={20}
        shadow-radius={5}
        shadow-bias={-0.0004}
        shadow-normalBias={0.01}
      />

      <mesh geometry={geo.cyc} material={mat.paper} receiveShadow />

      {/* lectern: post and X base, after Oefner's stand */}
      <mesh position={[0, postH / 2, plateWorld.z]} material={mat.acrylic} castShadow>
        <boxGeometry args={[0.2, postH, 0.2]} />
      </mesh>
      <mesh geometry={geo.fin} material={mat.fin} position={[0, 0, plateWorld.z]} rotation-y={Math.PI / 4} castShadow />
      <mesh geometry={geo.fin} material={mat.fin} position={[0, 0, plateWorld.z]} rotation-y={-Math.PI / 4} castShadow />

      <group
        ref={book}
        position={BOOK_POS}
        rotation-x={TILT - Math.PI / 2}
        onPointerDown={onDown}
        onPointerOver={() => {
          if (!drag.current) setCursor(gl.domElement, "grab");
        }}
        onPointerOut={() => {
          if (!drag.current) setCursor(gl.domElement, "");
        }}
      >
        {/* rest plate and its ledge */}
        <mesh position={[0, plateY, plateZ]} material={mat.plate} castShadow>
          <boxGeometry args={[plateW, plateH, 0.06]} />
        </mesh>
        <mesh position={[0, -H / 2 - 0.05, plateZ + 0.13]} material={mat.ledge} castShadow>
          <boxGeometry args={[plateW, 0.06, 0.26]} />
        </mesh>

        {SHEETS.map((s, i) => {
          const face = mat.face.get(s.t)!;
          return (
            <group
              key={i}
              ref={(el) => {
                items.current[i] = el;
              }}
              position={[0, 0, CR[i]]}
            >
              <mesh
                geometry={geo.box.get(s.t)}
                material={[mat.edgeX, mat.edgeX, mat.edgeY, mat.edgeY, face, face]}
                position={[G + W / 2, 0, 0]}
              />
              {/* where the type above lands */}
              <mesh geometry={geo.sheet} material={mat.shadow} position={[G + W / 2, 0, s.t / 2 + 0.0004]} receiveShadow />
              <mesh
                geometry={geo.sheet}
                material={mat.shadow}
                position={[G + W / 2, 0, -s.t / 2 - 0.0004]}
                rotation-x={Math.PI}
                receiveShadow
              />
              {inks?.[i].map((p, j) => (
                <mesh
                  key={j}
                  geometry={geo.unit}
                  material={inkMats![i][j]}
                  position={[G + p.cx, H / 2 - p.cy, s.t / 2 + 0.0012]}
                  scale={[p.width, p.height, 1]}
                  castShadow={!s.etch}
                />
              ))}
              {shades?.[i].map((x, j) => (
                <mesh
                  key={`shade${j}`}
                  geometry={geo.unit}
                  material={x.material}
                  position={[G + x.plane.cx + x.dx, H / 2 - x.plane.cy + x.dy, -s.t / 2 - GAP + 0.0008]}
                  scale={[x.plane.width, x.plane.height, 1]}
                />
              ))}
            </group>
          );
        })}

        {STITCH_Y.map((y, k) => (
          <mesh
            key={y}
            ref={(el) => {
              wires.current[k] = el;
            }}
            material={mat.metal}
          />
        ))}
      </group>
    </>
  );
}
