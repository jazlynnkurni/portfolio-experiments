import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { LetterDef, Stroke } from "./letters";

/* ------------------------------------------------------------------ */
/* Noise                                                               */
/* ------------------------------------------------------------------ */

const hash3 = (x: number, y: number, z: number) => {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
};
const smooth = (t: number) => t * t * (3 - 2 * t);

export const vnoise3 = (x: number, y: number, z: number) => {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = smooth(x - ix), fy = smooth(y - iy), fz = smooth(z - iz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash3(ix + dx, iy + dy, iz + dz);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), fx), l(c(0, 1, 0), c(1, 1, 0), fx), fy),
    l(l(c(0, 0, 1), c(1, 0, 1), fx), l(c(0, 1, 1), c(1, 1, 1), fx), fy),
    fz,
  ) * 2 - 1;
};

export const fbm3 = (x: number, y: number, z: number, oct = 3) => {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * vnoise3(x * f, y * f, z * f);
    n += a;
    a *= 0.5;
    f *= 2.03;
  }
  return s / n;
};

/* ------------------------------------------------------------------ */
/* Construction: how a material builds a letter                         */
/* ------------------------------------------------------------------ */

export type Construction = {
  /** cross-section: round, pillow (inflated foil / plush seam), box (machined) */
  section: "round" | "pillow" | "box";
  /** stroke radius multiplier */
  scale: number;
  /** depth (z) squash of the cross-section */
  depth: number;
  /** seam: positive ridge (inflatable), negative pinch (plush) */
  seam?: number;
  /** low-frequency handmade irregularity */
  lump?: { amp: number; freq: number };
  /** high-frequency dents (beaten metal) */
  dent?: { amp: number; freq: number };
  /** twisted strands instead of one tube (wire, rope) */
  strands?: { count: number; turns: number; tangle: number };
};

const sectionFn = (c: Construction) => {
  const seam = c.seam ?? 0;
  return (th: number): [number, number] => {
    const cs = Math.cos(th), sn = Math.sin(th);
    let x = cs, z = sn;
    if (c.section === "box") {
      const p = 2 / 4.5;
      x = Math.sign(cs) * Math.pow(Math.abs(cs), p);
      z = Math.sign(sn) * Math.pow(Math.abs(sn), p);
    } else if (c.section === "pillow") {
      // lens-like: full width in-plane, a soft puffed face
      z = sn * (0.82 + 0.18 * Math.abs(sn));
    }
    if (seam) {
      const k = Math.exp(-(sn * sn) / 0.012);
      x *= 1 + seam * k;
      z *= 1 + seam * k * 0.4;
    }
    return [x, z * c.depth];
  };
};

type TubeOpts = {
  pts: THREE.Vector3[];
  closed: boolean;
  radius: (t: number) => number;
  construction: Construction;
  radial: number;
  perUnit: number;
  seed: number;
  /** subtract this from every vertex (letter centring) */
  center: THREE.Vector3;
  /** blunt the start / end cap into a flat foot */
  feet?: { start: boolean; end: boolean };
};

/**
 * Tube along a planar curve with hemispherical caps, an arbitrary
 * cross-section and noise displacement. UVs: u runs along the length in
 * circumference units (so texels stay square), v wraps once around.
 */
function buildTube(o: TubeOpts): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(o.pts, o.closed, "centripetal", 0.5);
  const L = curve.getLength();
  const nSeg = Math.max(6, Math.ceil(L * o.perUnit));
  const section = sectionFn(o.construction);
  const R = o.radial;

  type Ring = { p: THREE.Vector3; n: THREE.Vector3; t: THREE.Vector3; r: number; s: number; pole?: boolean };
  const rings: Ring[] = [];
  const zAxis = new THREE.Vector3(0, 0, 1);

  const sample = (u: number): Ring => {
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u).normalize();
    const n = new THREE.Vector3(-t.y, t.x, 0).normalize();
    return { p, n, t, r: o.radius(u), s: u * L };
  };

  const body: Ring[] = [];
  for (let i = 0; i <= nSeg; i++) body.push(sample(o.closed ? i / nSeg : i / nSeg));

  const CAP = 7;
  const capLen = (isEnd: boolean) => ((isEnd ? o.feet?.end : o.feet?.start) ? 0.3 : 0.92);
  if (!o.closed) {
    const a = body[0];
    for (let k = CAP; k >= 1; k--) {
      const phi = (k / CAP) * (Math.PI / 2);
      rings.push({
        p: a.p.clone().addScaledVector(a.t, -a.r * Math.sin(phi) * capLen(false)),
        n: a.n, t: a.t,
        r: a.r * Math.cos(phi),
        s: -a.r * Math.sin(phi),
        pole: k === CAP,
      });
    }
  }
  rings.push(...body);
  if (!o.closed) {
    const b = body[body.length - 1];
    for (let k = 1; k <= CAP; k++) {
      const phi = (k / CAP) * (Math.PI / 2);
      rings.push({
        p: b.p.clone().addScaledVector(b.t, b.r * Math.sin(phi) * capLen(true)),
        n: b.n, t: b.t,
        r: b.r * Math.cos(phi),
        s: L + b.r * Math.sin(phi),
        pole: k === CAP,
      });
    }
  }

  let rMean = 0;
  for (const r of body) rMean += r.r;
  rMean /= body.length;
  const circ = Math.PI * 2 * rMean;

  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const lump = o.construction.lump;
  const dent = o.construction.dent;
  const off = new THREE.Vector3();
  const dir = new THREE.Vector3();

  for (const ring of rings) {
    for (let j = 0; j <= R; j++) {
      const th = (j / R) * Math.PI * 2;
      const [cx, cz] = section(th);
      off.copy(ring.n).multiplyScalar(cx * ring.r).addScaledVector(zAxis, cz * ring.r);
      const v = ring.p.clone().add(off);
      if ((lump || dent) && ring.r > 1e-4) {
        dir.copy(off).normalize();
        let d = 0;
        if (lump) d += lump.amp * fbm3(v.x * lump.freq + o.seed, v.y * lump.freq, v.z * lump.freq, 3);
        if (dent) d += dent.amp * vnoise3(v.x * dent.freq, v.y * dent.freq + o.seed, v.z * dent.freq);
        // fade displacement into the pole so caps stay closed
        const capFade = Math.min(1, ring.r / (rMean * 0.35));
        v.addScaledVector(dir, d * ring.r * 4 * capFade);
      }
      v.sub(o.center);
      pos.push(v.x, v.y, v.z);
      uv.push(ring.s / circ, j / R);
    }
  }

  const row = R + 1;
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < R; j++) {
      const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();

  // stitch normals across the duplicated seam column, the closed-loop seam
  // and the cap poles
  const nrm = g.getAttribute("normal") as THREE.BufferAttribute;
  const avg = (ids: number[]) => {
    const s = new THREE.Vector3();
    for (const k of ids) s.add(new THREE.Vector3(nrm.getX(k), nrm.getY(k), nrm.getZ(k)));
    s.normalize();
    for (const k of ids) nrm.setXYZ(k, s.x, s.y, s.z);
  };
  for (let i = 0; i < rings.length; i++) {
    if (rings[i].pole) {
      const ids: number[] = [];
      for (let j = 0; j <= R; j++) ids.push(i * row + j);
      // pole normal points straight out along the stroke
      const t = rings[i].t.clone().multiplyScalar(i === 0 ? -1 : 1);
      for (const k of ids) nrm.setXYZ(k, t.x, t.y, t.z);
    } else {
      avg([i * row, i * row + R]);
    }
  }
  if (o.closed) {
    const last = rings.length - 1;
    for (let j = 0; j <= R; j++) avg([j, last * row + j]);
    avg([0, R, last * row, last * row + R]);
  }
  nrm.needsUpdate = true;
  return g;
}

/* ------------------------------------------------------------------ */
/* Letters                                                             */
/* ------------------------------------------------------------------ */

const strokeCurve = (s: Stroke) =>
  new THREE.CatmullRomCurve3(
    s.pts.map(([x, y]) => new THREE.Vector3(x, y, 0)),
    !!s.closed,
    "centripetal",
    0.5,
  );

/** stroke ends that stand on the baseline get a flat foot, so tall letters can stand */
export function footEnds(s: Stroke) {
  if (s.closed) return { start: false, end: false };
  const c = strokeCurve(s);
  const test = (u: number) => c.getPointAt(u).y < 0.06 && Math.abs(c.getTangentAt(u).y) > 0.8;
  return { start: test(0), end: test(1) };
}

/** centre of the letter's silhouette (bbox of strokes, expanded by radius) */
export function letterCenter(def: LetterDef): THREE.Vector3 {
  const box = new THREE.Box2();
  for (const s of def.strokes) for (const [x, y] of s.pts) box.expandByPoint(new THREE.Vector2(x, y));
  box.expandByScalar(def.r);
  const c = box.getCenter(new THREE.Vector2());
  return new THREE.Vector3(c.x, c.y, 0);
}

export function letterBounds(def: LetterDef) {
  const box = new THREE.Box2();
  for (const s of def.strokes) for (const [x, y] of s.pts) box.expandByPoint(new THREE.Vector2(x, y));
  if (def.dot) box.expandByPoint(new THREE.Vector2(def.dot.at[0], def.dot.at[1] + def.dot.r - def.r));
  box.expandByScalar(def.r);
  return box;
}

export function buildLetterGeometry(def: LetterDef, c: Construction, seed = 0): THREE.BufferGeometry {
  const center = letterCenter(def);
  const parts: THREE.BufferGeometry[] = [];

  def.strokes.forEach((s, si) => {
    const taper = s.taper ?? (() => 1);
    const r0 = def.r * c.scale;
    if (c.strands) {
      const curve = strokeCurve(s);
      const L = curve.getLength();
      const { count, turns, tangle } = c.strands;
      const n = Math.max(60, Math.ceil(L * 90));
      for (let k = 0; k < count; k++) {
        const pts: THREE.Vector3[] = [];
        const phase0 = (k / count) * Math.PI * 2 + si * 1.3;
        for (let i = 0; i <= n; i++) {
          const u = s.closed ? i / n : i / n;
          const p = curve.getPointAt(Math.min(u, 0.99999));
          const t = curve.getTangentAt(Math.min(u, 0.99999));
          const nrm = new THREE.Vector3(-t.y, t.x, 0);
          // tangled: the bundle itself wanders a little in the plane
          const wander = tangle * fbm3(u * L * 2.2 + si * 7, k * 0.13, seed, 2);
          const ph = phase0 + u * L * turns * Math.PI * 2;
          const hr = r0 * taper(u) * 0.52;
          p.addScaledVector(nrm, Math.cos(ph) * hr + wander * r0);
          p.z += Math.sin(ph) * hr * c.depth;
          pts.push(p);
        }
        if (s.closed) pts.pop();
        parts.push(
          buildTube({
            pts, closed: !!s.closed,
            radius: () => r0 * 0.46,
            construction: { ...c, section: "round", depth: 1, lump: undefined, strands: undefined },
            radial: 22, perUnit: 110, seed: seed + k, center,
          }),
        );
      }
    } else {
      parts.push(
        buildTube({
          pts: s.pts.map(([x, y]) => new THREE.Vector3(x, y, 0)),
          closed: !!s.closed,
          radius: (t) => r0 * taper(t),
          construction: c,
          feet: footEnds(s),
          radial: c.section === "box" ? 36 : 30,
          perUnit: 46,
          seed: seed + si * 3.7,
          center,
        }),
      );
    }
  });

  const g = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  g.computeBoundingSphere();
  return g;
}

/** a soft dot: a sphere with the material's construction applied */
export function buildDotGeometry(r: number, c: Construction, seed = 0): THREE.BufferGeometry {
  const rr = r * Math.min(1.15, c.scale);
  const g = new THREE.SphereGeometry(rr, 40, 28);
  const p = g.getAttribute("position") as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const dir = v.clone().normalize();
    let d = 0;
    if (c.lump) d += c.lump.amp * fbm3(v.x * c.lump.freq * 3 + seed, v.y * c.lump.freq * 3, v.z * c.lump.freq * 3, 3) * 3;
    if (c.dent) d += c.dent.amp * vnoise3(v.x * c.dent.freq * 3, v.y * c.dent.freq * 3, v.z * c.dent.freq * 3) * 2;
    if (c.section === "box") {
      // a machined bead: slightly flattened faces
      const m = Math.max(Math.abs(dir.x), Math.abs(dir.y), Math.abs(dir.z));
      v.multiplyScalar(0.86 + 0.14 * m);
    }
    v.addScaledVector(dir, d * rr * 2);
    v.z *= c.section === "pillow" ? c.depth * 0.95 : c.depth;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/* ------------------------------------------------------------------ */
/* Colliders: compound capsules along every stroke                      */
/* ------------------------------------------------------------------ */

export type CapsuleSpec = {
  position: [number, number, number];
  rotation: [number, number, number];
  halfHeight: number;
  radius: number;
  /** density multiplier: letters are bottom-weighted, like a weighted toy */
  weight: number;
};

export type BoxSpec = { position: [number, number, number]; half: [number, number, number] };

export function buildColliders(def: LetterDef, scale = 1): { capsules: CapsuleSpec[]; boxes: BoxSpec[] } {
  const center = letterCenter(def);
  const out: CapsuleSpec[] = [];
  const boxes: BoxSpec[] = [];
  const bb = letterBounds(def);
  const weightAt = (y: number) => {
    const hn = (y - bb.min.y) / Math.max(0.01, bb.max.y - bb.min.y);
    return 1 + 7 * Math.pow(1 - Math.min(1, Math.max(0, hn)), 4);
  };
  const Y = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const s of def.strokes) {
    const curve = strokeCurve(s);
    const L = curve.getLength();
    const taper = s.taper ?? (() => 1);
    const feet = footEnds(s);
    // pull capsules back from a foot so the flat box is what touches down
    const ua = feet.start ? (def.r * taper(0) * 0.7) / L : 0;
    const ub = feet.end ? 1 - (def.r * taper(1) * 0.7) / L : 1;
    for (const [on, u] of [[feet.start, 0], [feet.end, 1]] as const) {
      if (!on) continue;
      const p = curve.getPointAt(u);
      const r = def.r * scale * taper(u);
      const h = 0.04;
      boxes.push({ position: [p.x - center.x, p.y - r * 0.3 + h - center.y, -center.z], half: [r * 1.0, h, r * 0.78] });
    }
    const n = Math.max(1, Math.round(((ub - ua) * L) / 0.2));
    for (let i = 0; i < n; i++) {
      const u0 = ua + ((ub - ua) * i) / n, u1 = ua + ((ub - ua) * (i + 1)) / n;
      const a = curve.getPointAt(u0), b = curve.getPointAt(Math.min(u1, 1));
      const mid = a.clone().add(b).multiplyScalar(0.5).sub(center);
      const d = b.clone().sub(a);
      const len = d.length();
      q.setFromUnitVectors(Y, d.normalize());
      e.setFromQuaternion(q);
      out.push({
        position: [mid.x, mid.y, mid.z],
        rotation: [e.x, e.y, e.z],
        halfHeight: Math.max(0.001, len / 2),
        radius: def.r * scale * taper((u0 + u1) / 2),
        weight: weightAt(mid.y + center.y),
      });
    }
  }
  return { capsules: out, boxes };
}
