"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { paperSize, useViewport } from "./CrumpledNote";
import Shell from "./Shell";
import { reduced, useToday } from "./today";
import s from "./cookie.module.css";

/*
 * 1 · Cookie. A baked fortune cookie, built the way one is made: a thin disc
 * folded in half over its diameter, then the fold bent over a rim so the
 * open edges flare into two lobes. It has real thickness, a toasted rim and
 * a pale middle, speckle and pores. Tap and it snaps at the bend along a
 * jagged break, crumbs drop, and the paper slip shows. Tap the slip and it
 * comes out and unrolls into the day.
 */

const T = 0.042; // dough thickness
const R0 = 0.56; // radius of the fold's cross-section
const RB = 0.68; // radius of the arch the crease is bent into

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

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

/** colour and bump maps: pale middle, toasted rim, mottling, speckle, pores */
function bake() {
  const N = 1024;
  const r = rng(20261202);
  const col = document.createElement("canvas");
  col.width = col.height = N;
  const c = col.getContext("2d")!;
  // crumb colour everywhere first; the corners are the break's crumb patch
  c.fillStyle = "#e9cf98";
  c.fillRect(0, 0, N, N);
  const g = c.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
  g.addColorStop(0, "#e8c27c");
  g.addColorStop(0.5, "#e3b768");
  g.addColorStop(0.78, "#d39d4a");
  g.addColorStop(0.92, "#bb7e2f");
  g.addColorStop(1, "#9c6020");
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
    c.fillStyle = dark ? `rgba(150,88,30,${0.03 + r() * 0.05})` : `rgba(250,226,170,${0.03 + r() * 0.05})`;
    c.beginPath();
    c.arc(x, y, rad, 0, Math.PI * 2);
    c.fill();
  }
  // speckle
  for (let i = 0; i < 9000; i++) {
    c.fillStyle = `rgba(${110 + r() * 40},${60 + r() * 30},${20 + r() * 20},${0.12 + r() * 0.25})`;
    c.beginPath();
    c.arc(r() * N, r() * N, 0.4 + r() * 1.3, 0, Math.PI * 2);
    c.fill();
  }
  // pores in the crumb patch
  for (let i = 0; i < 400; i++) {
    c.fillStyle = `rgba(170,120,60,${0.2 + r() * 0.3})`;
    c.beginPath();
    c.arc(r() * 110, r() * 110, 0.6 + r() * 2, 0, Math.PI * 2);
    c.fill();
  }

  const bmp = document.createElement("canvas");
  bmp.width = bmp.height = N;
  const b = bmp.getContext("2d")!;
  b.fillStyle = "#808080";
  b.fillRect(0, 0, N, N);
  for (let i = 0; i < 5000; i++) {
    const v = Math.round(110 + r() * 40);
    b.fillStyle = `rgba(${v},${v},${v},0.35)`;
    b.beginPath();
    b.arc(r() * N, r() * N, 1 + r() * 6, 0, Math.PI * 2);
    b.fill();
  }
  for (let i = 0; i < 2200; i++) {
    b.fillStyle = `rgba(40,40,40,${0.3 + r() * 0.4})`;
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

type Phase = "whole" | "cracked" | "pulled";

function CookieScene({ phase, slipW, onCracked }: { phase: Phase; slipW: number; onCracked: () => void }) {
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
      sheenColor: new THREE.Color("#f5dcaa"),
      sheenRoughness: 0.6,
      side: THREE.DoubleSide,
    });
  }, []);

  const L = useRef<THREE.Group>(null);
  const R = useRef<THREE.Group>(null);
  const slip = useRef<THREE.Mesh>(null);
  const crumbs = useRef<THREE.InstancedMesh>(null);
  const c = useRef(0);
  const pull = useRef(0);
  const told = useRef(false);
  const crumbState = useMemo(() => {
    const r = rng(7);
    return Array.from({ length: 16 }, () => ({
      p: new THREE.Vector3((r() - 0.5) * 0.12, 0.05 + r() * 0.1, 0.2 + r() * 0.2),
      v: new THREE.Vector3((r() - 0.5) * 1.6, 0.4 + r() * 0.9, (r() - 0.2) * 0.8),
      s: 0.012 + r() * 0.022,
      rot: new THREE.Euler(r() * 6, r() * 6, r() * 6),
    }));
  }, []);
  const tmp = useMemo(() => new THREE.Object3D(), []);
  const crumbGeo = useMemo(() => new THREE.DodecahedronGeometry(1, 0), []);
  const invalidate = useThree((st) => st.invalidate);

  useFrame((_, dt) => {
    const k = Math.min(dt, 1 / 30);
    const target = phase === "whole" ? 0 : 1;
    if (reduced()) c.current = target;
    else c.current += (target - c.current) * (1 - Math.exp(-k * 7.5));
    if (Math.abs(target - c.current) < 0.001) c.current = target;
    const e = c.current;
    if (phase !== "whole" && e > 0.96 && !told.current) {
      told.current = true;
      onCracked();
    }
    if (phase === "whole") told.current = false;

    for (const [g, sd] of [
      [L.current, -1],
      [R.current, 1],
    ] as const) {
      if (!g) continue;
      g.position.set(sd * 0.46 * e, -0.04 * e, -0.05 * e);
      g.rotation.set(0.1 * e, sd * 0.32 * e, -sd * 0.3 * e);
    }

    const pt = phase === "pulled" ? 1 : 0;
    pull.current += (pt - pull.current) * (1 - Math.exp(-k * 9));
    if (slip.current) {
      slip.current.visible = e > 0.02 && pull.current < 0.98;
      slip.current.position.set(0, 0.04 + 0.12 * e + 0.5 * pull.current, 0.28 + 0.4 * pull.current);
      slip.current.rotation.set(-0.35 * (1 - pull.current), 0, 0.04 * (1 - e));
      slip.current.scale.set(lerp(0.4, 1, e), 1, 1);
    }

    // crumbs drop once, then rest out of frame
    const im = crumbs.current;
    let falling = false;
    if (im) {
      const show = e > 0.01;
      crumbState.forEach((cr, i) => {
        if (show && cr.p.y > -1.4) {
          cr.v.y -= 4.5 * k;
          cr.p.addScaledVector(cr.v, k);
          falling = true;
        }
        tmp.position.copy(cr.p);
        tmp.rotation.copy(cr.rot);
        tmp.scale.setScalar(show && cr.p.y > -1.4 ? cr.s : 0);
        tmp.updateMatrix();
        im.setMatrixAt(i, tmp.matrix);
      });
      im.instanceMatrix.needsUpdate = true;
    }

    if (falling || Math.abs(target - c.current) > 0 || Math.abs(pt - pull.current) > 0.001) invalidate();
  });

  // reset the crumbs when the cookie is whole again, and draw on every change
  useEffect(() => {
    if (phase === "whole") {
      const r = rng(7);
      crumbState.forEach((cr) => {
        cr.p.set((r() - 0.5) * 0.12, 0.05 + r() * 0.1, 0.2 + r() * 0.2);
        cr.v.set((r() - 0.5) * 1.6, 0.4 + r() * 0.9, (r() - 0.2) * 0.8);
      });
    }
    invalidate();
  }, [phase, crumbState, invalidate]);

  const orient = [0.12, -0.32, 0] as const;

  return (
    <>
      <ambientLight intensity={0.35} />
      <hemisphereLight args={["#fff4e2", "#a07c52", 0.7]} />
      <directionalLight position={[-2.6, 3.4, 4]} intensity={2.4} color="#fff3e0" />
      <directionalLight position={[3, -0.6, 2.2]} intensity={0.55} color="#ffd9a8" />
      <group position={[0, 0.05, 0]}>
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
        <mesh ref={slip} visible={false}>
          <planeGeometry args={[slipW, 0.11]} />
          <meshStandardMaterial color="#fbfaf6" roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
        <instancedMesh ref={crumbs} args={[crumbGeo, mat, crumbState.length]} />
      </group>
      <ContactShadows position={[0, -0.42, 0]} opacity={0.32} blur={2.6} scale={4} far={1.4} color="#5a3a14" />
    </>
  );
}

export default function Cookie() {
  const aff = useToday();
  const vp = useViewport();
  const [phase, setPhase] = useState<Phase>("whole");
  const [ready, setReady] = useState(false);
  const paper = vp.w ? paperSize(aff, Math.min(vp.w - 48, 380), vp.h * 0.62) : null;

  // world units per pixel at the cookie's depth: fov 32, camera 4.4 away
  const unitsTall = 2 * 4.4 * Math.tan((32 / 2) * (Math.PI / 180));
  const slipW = paper && vp.h ? Math.min(1.5, (paper.w / vp.h) * unitsTall) : 1.2;

  const tap = () => {
    if (phase === "whole") setPhase("cracked");
    else if (phase === "cracked" && ready) setPhase("pulled");
  };

  const done = phase === "pulled";

  return (
    <Shell
      n={1}
      hint={phase === "whole" ? "Tap to crack it open" : "Pull the slip"}
      done={done}
      onAgain={() => {
        setPhase("whole");
        setReady(false);
      }}
    >
      <div className={s.wrap}>
        <div className={s.canvas} data-off={done ? "" : undefined}>
          <Canvas
            frameloop="always"
            dpr={[1, 2]}
            camera={{ fov: 32, position: [0, 1.5, 4.1], near: 0.1, far: 50 }}
            onCreated={({ camera }) => camera.lookAt(0, 0, 0)}
            gl={{ antialias: true }}
          >
            <CookieScene phase={phase} slipW={slipW} onCracked={() => setReady(true)} />
          </Canvas>
        </div>
        <button
          type="button"
          className={s.hit}
          aria-label={phase === "whole" ? "Crack the cookie" : "Pull the slip"}
          onClick={tap}
          disabled={done}
        />
        {paper && (
          <div className={s.card} data-on={done ? "" : undefined} style={{ width: paper.w, height: paper.h }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={aff.src} alt={aff.alt} draggable={false} style={{ position: "absolute", left: paper.pad, top: paper.pad, width: paper.w - paper.pad * 2, height: paper.h - paper.pad * 2 }} />
          </div>
        )}
      </div>
    </Shell>
  );
}
