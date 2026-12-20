"use client";

import { ContactShadows, Environment, Lightformer } from "@react-three/drei";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import {
  BallCollider,
  CapsuleCollider,
  CuboidCollider,
  Physics,
  RigidBody,
  useAfterPhysicsStep,
  useBeforePhysicsStep,
  useRapier,
  type RapierRigidBody,
} from "@react-three/rapier";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import { buildColliders, buildDotGeometry, buildLetterGeometry, letterBounds, letterCenter } from "./geometry";
import { LETTERS, LETTER_GAP, WORD_BREAK, WORD_GAP, type LetterDef } from "./letters";
import { MATERIALS, POOL, surfaceFor, type MaterialDef } from "./materials";
import { playImpact, unlockAudio } from "./sound";

export const PAPER = "#FAF9F7";
const G = 24;
const D = 0.46; // half depth of the slab the letters live in
const FOV = 20;
const TILT = (5 * Math.PI) / 180;
const FLOOR_FRAC = 0.3;

/** stable pseudo-random in -0.5..0.5, so spawn jitter stays pure */
const jit = (seed: number, n: number) => {
  const h = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453;
  return h - Math.floor(h) - 0.5;
};

/** Jaz's ease-out, cubic-bezier(0.2, 0.8, 0.1, 1) */
function easeOut(t: number) {
  const x1 = 0.2, y1 = 0.8, x2 = 0.1, y2 = 1;
  const bx = (u: number) => 3 * x1 * u * (1 - u) ** 2 + 3 * x2 * u * u * (1 - u) + u ** 3;
  const by = (u: number) => 3 * y1 * u * (1 - u) ** 2 + 3 * y2 * u * u * (1 - u) + u ** 3;
  let lo = 0, hi = 1, u = t;
  for (let i = 0; i < 24; i++) {
    u = (lo + hi) / 2;
    if (bx(u) < t) lo = u;
    else hi = u;
  }
  return by(u);
}

const setSensors = (b: RapierRigidBody, on: boolean) => {
  for (let i = 0; i < b.numColliders(); i++) b.collider(i).setSensor(on);
};

/* ------------------------------------------------------------------ */
/* Shared world state                                                  */
/* ------------------------------------------------------------------ */

type Deform = { s: number; v: number; target: number; dir: THREE.Vector3 };

type Entry = {
  key: string;
  index: number;
  isDot: boolean;
  body: RapierRigidBody;
  mat: MaterialDef;
  group: THREE.Object3D | null;
  deform: Deform;
  prevV: THREE.Vector3;
  applied: THREE.Vector3;
  external: THREE.Vector3;
  lastSound: number;
  grabbedBy: number;
  slot: THREE.Vector3;
  lastTap: { t: number; x: number; y: number };
};

type Grab = {
  key: string;
  local: THREE.Vector3;
  plane: THREE.Plane;
  target: THREE.Vector3;
  vel: THREE.Vector3;
  lastT: number;
  last: THREE.Vector3;
};

type Shake = { x: number; y: number; t: number; vx: number; vy: number };

export type SceneApi = {
  reset: () => void;
  save: () => void;
  /** open the floor, let the letters fall away, then call done */
  dropAgain: (done: () => void) => void;
};

/* geometry is built once per letter and material, then reused, so nothing
   is generated while letters are in the air */
const geoCache = new Map<string, THREE.BufferGeometry>();
const letterGeom = (def: LetterDef, matId: string, index: number) => {
  const key = `${def.id}|${matId}`;
  if (!geoCache.has(key)) geoCache.set(key, buildLetterGeometry(def, MATERIALS[matId].construction, index * 3.1));
  return geoCache.get(key)!;
};
const dotGeom = (r: number, matId: string) => {
  const key = `dot|${matId}`;
  if (!geoCache.has(key)) geoCache.set(key, buildDotGeometry(r, MATERIALS[matId].construction, 9.3));
  return geoCache.get(key)!;
};
/* shaders compile once per page load; compiling again on a redrop breaks
   the see-through (transmission) materials in this three.js version */
let shadersWarmed = false;

type Layout = {
  W: number;
  H: number;
  narrow: boolean;
  slots: THREE.Vector3[];
  dotSlot: THREE.Vector3;
  spawnY: number;
  top: number;
};

const I_INDEX = LETTERS.findIndex((l) => l.id === "i");

function computeLayout(aspect: number): Layout {
  // phones keep the phrase on one tighter row; the tall canvas above is
  // throwing room
  const narrow = aspect < 0.95;
  const gap = narrow ? 0.14 : LETTER_GAP;
  const wordGap = narrow ? 0.34 : WORD_GAP;
  const adv = (i: number) => LETTERS[i].advance + gap;
  let rowW = wordGap;
  LETTERS.forEach((_, i) => (rowW += adv(i)));
  const H = Math.max(rowW / (narrow ? 0.94 : 0.8) / aspect, 4.6);
  const W = H * aspect;

  const slots: THREE.Vector3[] = [];
  const restY = (def: LetterDef) => letterCenter(def).y - letterBounds(def).min.y + 0.01;
  let x = -rowW / 2;
  LETTERS.forEach((def, i) => {
    const c = letterCenter(def);
    slots.push(new THREE.Vector3(x + adv(i) / 2 + c.x, restY(def), 0));
    x += adv(i);
    if (i === WORD_BREAK) x += wordGap;
  });
  const iDef = LETTERS[I_INDEX];
  const ic = letterCenter(iDef);
  const dotSlot = slots[I_INDEX].clone().add(new THREE.Vector3(iDef.dot!.at[0] - ic.x, iDef.dot!.at[1] - ic.y, 0));
  const top = H * (1 - FLOOR_FRAC);
  return { W, H, narrow, slots, dotSlot, spawnY: top + 1.9, top };
}

/* ------------------------------------------------------------------ */
/* Scene                                                               */
/* ------------------------------------------------------------------ */

type SceneProps = {
  gen: number;
  assign: string[];
  gravity: boolean;
  apiRef: MutableRefObject<SceneApi | null>;
  onCycle: (index: number) => void;
};

export default function Scene(props: SceneProps) {
  const { size, camera } = useThree();
  const aspect = size.width / Math.max(1, size.height);
  const layout = useMemo(() => computeLayout(aspect), [aspect]);

  useLayoutEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const dist = layout.H / 2 / Math.tan(((FOV / 2) * Math.PI) / 180);
    const yc = layout.H * (0.5 - FLOOR_FRAC);
    cam.fov = FOV;
    cam.near = 1;
    cam.far = dist * 3;
    cam.position.set(0, yc + Math.sin(TILT) * dist, Math.cos(TILT) * dist);
    cam.lookAt(0, yc, 0);
    cam.updateProjectionMatrix();
  }, [camera, layout]);

  return (
    <>
      <color attach="background" args={[PAPER]} />
      <Lights layout={layout} />
      {/* physics steps on its own loop and asks for a frame only while a body
          is awake, so the canvas (frameloop="demand") rests once all sleep */}
      <Physics gravity={[0, props.gravity ? -G : 0, 0]} timeStep={1 / 60} numSolverIterations={8} updateLoop="independent">
        <World {...props} layout={layout} />
      </Physics>
      <ContactShadows
        position={[0, 0.003, 0]}
        scale={[layout.W * 1.1, D * 2]}
        resolution={512}
        far={1.1}
        blur={1.6}
        opacity={0.5}
        color="#3b2d22"
        frames={Infinity}
      />
    </>
  );
}

function Lights({ layout }: { layout: Layout }) {
  const light = useRef<THREE.DirectionalLight>(null);
  useLayoutEffect(() => {
    const l = light.current;
    if (!l) return;
    const cam = l.shadow.camera as THREE.OrthographicCamera;
    const s = Math.max(layout.W, layout.H) * 0.7;
    cam.left = -s; cam.right = s; cam.top = s; cam.bottom = -s;
    cam.near = 0.5; cam.far = 40;
    cam.updateProjectionMatrix();
    l.target.position.set(0, layout.H * 0.25, 0);
    l.target.updateMatrixWorld();
  }, [layout]);
  return (
    <>
      <Environment resolution={256} frames={1}>
        <color attach="background" args={["#77716a"]} />
        <Lightformer form="rect" intensity={2.4} position={[0, 6, 2]} rotation-x={Math.PI / 2} scale={[12, 6, 1]} color="#fffaf2" />
        <Lightformer form="rect" intensity={3.2} position={[-6, 2, 4]} scale={[2.2, 9, 1]} target={[0, 0, 0]} color="#ffffff" />
        <Lightformer form="rect" intensity={1.8} position={[6, 1.5, 3]} scale={[1.2, 8, 1]} target={[0, 0, 0]} color="#fff4e6" />
        <Lightformer form="rect" intensity={1.4} position={[0, 1, -7]} scale={[14, 1.6, 1]} target={[0, 0, 0]} color="#ffe9d6" />
        <Lightformer form="rect" intensity={2.2} position={[0, 0.5, 8]} scale={[16, 0.5, 1]} target={[0, 0, 0]} color="#ffffff" />
        <Lightformer form="rect" intensity={0.8} position={[0, -1.5, 8]} scale={[16, 2, 1]} target={[0, 0, 0]} color="#efe6da" />
        <Lightformer form="rect" intensity={0.9} position={[0, -5, 0]} rotation-x={-Math.PI / 2} scale={[14, 14, 1]} color="#f6efe4" />
        <Lightformer form="circle" intensity={4} position={[3, 4, 6]} scale={1.4} target={[0, 0, 0]} color="#ffffff" />
      </Environment>
      <ambientLight intensity={0.25} color="#fff6ea" />
      <directionalLight
        ref={light}
        position={[-4, layout.H * 1.6 + 4, 7]}
        intensity={1.5}
        color="#fffaf1"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
        shadow-radius={5}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* World: bounds, letters, interaction                                  */
/* ------------------------------------------------------------------ */

function World({ gen, assign, gravity, apiRef, onCycle, layout }: SceneProps & { layout: Layout }) {
  const { world, rapier } = useRapier();
  const { camera, gl, scene, invalidate } = useThree();
  const entries = useRef(new Map<string, Entry>());
  const grabs = useRef(new Map<number, Grab>());
  const shakes = useRef(new Map<number, Shake>());
  const joint = useRef<ReturnType<typeof world.createImpulseJoint> | null>(null);
  const resetUntil = useRef(0);
  const resetFrom = useRef<{ t0: number; dur: number; poses: Map<string, { p: THREE.Vector3; q: THREE.Quaternion }> } | null>(null);
  const [spawned, setSpawned] = useState(0);
  const layoutRef = useRef(layout);
  const gravityRef = useRef(gravity);
  const onCycleRef = useRef(onCycle);
  useLayoutEffect(() => {
    layoutRef.current = layout;
    gravityRef.current = gravity;
    onCycleRef.current = onCycle;
  });
  const [seed, setSeed] = useState(1);
  const [floorOpen, setFloorOpen] = useState(false);
  const assignRef = useRef(assign);
  useLayoutEffect(() => {
    assignRef.current = assign;
  });

  /* ---- drop the letters in, one by one ---- */
  useEffect(() => {
    entries.current.clear();
    joint.current = null;
    setSpawned(0);
    // the old letters are gone by now, so the floor can close under the new ones
    setFloorOpen(false);
    setSeed(Math.random() * 1000);
    let n = 0;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      n++;
      setSpawned(n);
      if (n < LETTERS.length) timer = setTimeout(next, 260);
    };
    // build every geometry, and on first load compile every shader, before
    // the first letter falls, so no frame stalls mid-drop
    const warm = new THREE.Group();
    const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.position.set(0, -50, 0);
      warm.add(mesh);
    };
    const a = assignRef.current;
    LETTERS.forEach((def, i) => add(letterGeom(def, a[i], i), surfaceFor(a[i])));
    add(dotGeom(LETTERS[I_INDEX].dot!.r, a[I_INDEX]), surfaceFor(a[I_INDEX]));
    POOL.forEach((id) => add(letterGeom(LETTERS[0], a[0], 0), surfaceFor(id)));
    const compile = !shadersWarmed;
    if (compile) scene.add(warm);
    const start = async () => {
      if (compile) {
        try {
          await gl.compileAsync(scene, camera);
          shadersWarmed = true;
        } catch {
          /* older drivers: shaders compile on first draw instead */
        }
      }
      warm.children.forEach((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial;
        [m.map, m.normalMap, m.roughnessMap].forEach((t) => t && gl.initTexture(t));
      });
      scene.remove(warm);
      if (!cancelled) timer = setTimeout(next, 200);
    };
    void start();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      scene.remove(warm);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gen]);

  /* ---- the i keeps its dot until it is pulled or knocked off ---- */
  const attachDot = () => {
    const stem = entries.current.get("i");
    const dot = entries.current.get("i-dot");
    if (!stem || !dot || joint.current) return;
    const iDef = LETTERS[I_INDEX];
    const c = letterCenter(iDef);
    const a1 = { x: iDef.dot!.at[0] - c.x, y: iDef.dot!.at[1] - c.y, z: 0 };
    const id = { x: 0, y: 0, z: 0, w: 1 };
    const data = rapier.JointData.fixed(a1, id, { x: 0, y: 0, z: 0 }, id);
    joint.current = world.createImpulseJoint(data, stem.body, dot.body, true);
  };
  const detachDot = () => {
    if (!joint.current) return;
    try {
      world.removeImpulseJoint(joint.current, true);
    } catch {
      /* body already gone */
    }
    joint.current = null;
  };

  /** an impulse from outside the sim (shake, gravity change); not an impact */
  const kick = (e: Entry, x: number, y: number, z: number) => {
    const m = e.body.mass();
    e.body.applyImpulse({ x: x * m, y: y * m, z: z * m }, true);
    e.external.add(new THREE.Vector3(x, y, z));
  };

  const register = (e: Entry) => {
    entries.current.set(e.key, e);
    if (e.key === "i-dot" || e.key === "i") {
      const stem = entries.current.get("i");
      const dot = entries.current.get("i-dot");
      if (stem && dot) {
        const iDef = LETTERS[I_INDEX];
        const c = letterCenter(iDef);
        const r = stem.body.rotation();
        const p = stem.body.translation();
        const home = new THREE.Vector3(iDef.dot!.at[0] - c.x, iDef.dot!.at[1] - c.y, 0)
          .applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w))
          .add(new THREE.Vector3(p.x, p.y, p.z));
        dot.body.setTranslation(home, true);
        dot.body.setRotation(r, true);
        attachDot();
      }
    }
  };
  const unregister = (key: string) => {
    entries.current.delete(key);
    if (key === "i" || key === "i-dot") joint.current = null;
  };

  /* ---- slots follow the layout ---- */
  useEffect(() => {
    entries.current.forEach((e) => {
      e.slot.copy(e.isDot ? layout.dotSlot : layout.slots[e.index]);
      // keep everything inside the walls after a resize
      const p = e.body.translation();
      const lim = layout.W / 2 - 0.5;
      if (Math.abs(p.x) > lim) e.body.setTranslation({ x: Math.sign(p.x) * lim, y: Math.max(p.y, 1), z: p.z }, true);
    });
  }, [layout]);

  /* ---- gravity off: let everything lift and drift ---- */
  const firstGravity = useRef(true);
  useEffect(() => {
    if (firstGravity.current) {
      firstGravity.current = false;
      return;
    }
    entries.current.forEach((e) => {
      e.body.wakeUp();
      if (!gravity) {
        const m = e.body.mass();
        kick(e, (Math.random() - 0.5) * 0.8, 0.7 + Math.random() * 1.1, 0);
        e.body.applyTorqueImpulse({ x: (Math.random() - 0.5) * 0.04 * m, y: (Math.random() - 0.5) * 0.04 * m, z: (Math.random() - 0.5) * 0.25 * m }, true);
      }
    });
  }, [gravity]);

  /* ---- pointer plumbing ---- */
  const ray = useMemo(() => new THREE.Raycaster(), []);
  const ndc = useMemo(() => new THREE.Vector2(), []);
  const toWorld = (cx: number, cy: number, plane: THREE.Plane, out: THREE.Vector3) => {
    const r = gl.domElement.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.ray.intersectPlane(plane, out);
  };

  const grab = (key: string, ev: ThreeEvent<PointerEvent>) => {
    ev.stopPropagation();
    unlockAudio();
    const e = entries.current.get(key);
    if (!e) return;
    const now = performance.now();
    const { clientX: x, clientY: y } = ev.nativeEvent;
    if (now - e.lastTap.t < 320 && Math.hypot(x - e.lastTap.x, y - e.lastTap.y) < 14) {
      onCycleRef.current(e.index);
      e.lastTap.t = 0;
    } else e.lastTap = { t: now, x, y };

    if (e.isDot) detachDot();
    const p = e.body.translation();
    const q = e.body.rotation();
    const inv = new THREE.Quaternion(q.x, q.y, q.z, q.w).invert();
    const local = ev.point.clone().sub(new THREE.Vector3(p.x, p.y, p.z)).applyQuaternion(inv);
    const normal = new THREE.Vector3();
    camera.getWorldDirection(normal).negate();
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, ev.point);
    grabs.current.set(ev.pointerId, {
      key, local, plane, target: ev.point.clone(), vel: new THREE.Vector3(), lastT: now, last: ev.point.clone(),
    });
    e.grabbedBy++;
    e.body.wakeUp();
    gl.domElement.style.cursor = "grabbing";
  };

  const startShake = (ev: ThreeEvent<PointerEvent>) => {
    unlockAudio();
    const { clientX: x, clientY: y } = ev.nativeEvent;
    shakes.current.set(ev.pointerId, { x, y, t: performance.now(), vx: 0, vy: 0 });
  };

  useEffect(() => {
    const el = gl.domElement;
    const tmp = new THREE.Vector3();
    const move = (pe: PointerEvent) => {
      const g = grabs.current.get(pe.pointerId);
      if (g) {
        if (toWorld(pe.clientX, pe.clientY, g.plane, tmp)) {
          const now = performance.now();
          const dt = Math.max(0.004, (now - g.lastT) / 1000);
          const inst = tmp.clone().sub(g.last).divideScalar(dt);
          g.vel.lerp(inst, 0.35);
          g.last.copy(tmp);
          g.lastT = now;
          g.target.copy(tmp);
        }
        return;
      }
      const s = shakes.current.get(pe.pointerId);
      if (s) {
        const now = performance.now();
        const dt = Math.max(0.008, (now - s.t) / 1000);
        const wpp = layoutRef.current.H / el.clientHeight;
        const vx = ((pe.clientX - s.x) * wpp) / dt;
        const vy = (-(pe.clientY - s.y) * wpp) / dt;
        const dvx = vx - s.vx, dvy = vy - s.vy;
        const mag = Math.hypot(dvx, dvy);
        if (mag > 6) {
          const k = Math.min(1, 22 / mag) * 0.26;
          entries.current.forEach((e) => {
            const m = e.body.mass();
            kick(e, dvx * k, Math.max(0, dvy * k) + Math.abs(dvx) * k * 0.15, 0);
            e.body.applyTorqueImpulse({ x: 0, y: 0, z: (Math.random() - 0.5) * 0.04 * mag * k * m }, true);
          });
        }
        s.vx = vx; s.vy = vy; s.x = pe.clientX; s.y = pe.clientY; s.t = now;
        return;
      }
    };
    const up = (pe: PointerEvent) => {
      const g = grabs.current.get(pe.pointerId);
      if (g) {
        const e = entries.current.get(g.key);
        if (e) {
          e.grabbedBy = Math.max(0, e.grabbedBy - 1);
          e.deform.target = 0;
        }
        grabs.current.delete(pe.pointerId);
        if (grabs.current.size === 0) el.style.cursor = hoverKey.current ? "grab" : "";
      }
      shakes.current.delete(pe.pointerId);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, camera]);

  const hoverKey = useRef<string | null>(null);
  const hover = (key: string | null) => {
    hoverKey.current = key;
    if (grabs.current.size === 0) gl.domElement.style.cursor = key ? "grab" : "";
  };

  /* ---- shake the phone to knock it over (where the browser allows) ---- */
  useEffect(() => {
    let last = 0;
    const onMotion = (ev: DeviceMotionEvent) => {
      const a = ev.acceleration;
      if (!a || a.x == null || a.y == null) return;
      const mag = Math.hypot(a.x, a.y);
      const now = performance.now();
      if (mag < 12 || now - last < 90) return;
      last = now;
      entries.current.forEach((e) => {
        kick(e, -a.x! * 0.09, Math.abs(a.y!) * 0.08 + 1.5, 0);
      });
    };
    window.addEventListener("devicemotion", onMotion);
    return () => window.removeEventListener("devicemotion", onMotion);
  }, []);

  /* ---- api for the controls ---- */
  useEffect(() => {
    apiRef.current = {
      dropAgain: (done) => {
        grabs.current.clear();
        detachDot();
        setFloorOpen(true);
        entries.current.forEach((e) => {
          e.grabbedBy = 0;
          e.body.wakeUp();
          if (!gravityRef.current) e.body.setLinvel({ x: 0, y: -10, z: 0 }, true);
        });
        setTimeout(done, 750);
      },
      reset: () => {
        // lift every letter out of the pile and set it back down in its slot;
        // contacts are off in flight so nothing snags on the way home
        detachDot();
        grabs.current.forEach((g) => {
          const e = entries.current.get(g.key);
          if (e) e.grabbedBy = 0;
        });
        grabs.current.clear();
        const poses = new Map<string, { p: THREE.Vector3; q: THREE.Quaternion }>();
        entries.current.forEach((e, k) => {
          const p = e.body.translation();
          const r = e.body.rotation();
          poses.set(k, { p: new THREE.Vector3(p.x, p.y, p.z), q: new THREE.Quaternion(r.x, r.y, r.z, r.w) });
          setSensors(e.body, true);
          e.body.wakeUp();
        });
        const dur = 900;
        resetFrom.current = { t0: performance.now(), dur, poses };
        resetUntil.current = performance.now() + dur;
      },
      save: () => {
        gl.render(scene, camera);
        gl.domElement.toBlob((b) => {
          if (!b) return;
          const a = document.createElement("a");
          a.href = URL.createObjectURL(b);
          a.download = "chillax-yo.png";
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        }, "image/png");
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera]);

  /* ---- before each step: grab springs and the reset ---- */
  const v3 = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), q: new THREE.Quaternion(), q2: new THREE.Quaternion() }), []);
  useBeforePhysicsStep((w) => {
    const dt = w.timestep;
    const now = performance.now();
    const resetting = now < resetUntil.current;
    if (!resetting && resetUntil.current > 0) {
      resetUntil.current = 0;
      entries.current.forEach((e) => {
        e.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        e.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        setSensors(e.body, false);
      });
      resetFrom.current = null;
      attachDot();
    }

    entries.current.forEach((e) => {
      e.applied.copy(e.external);
      e.external.set(0, 0, 0);
    });

    if (resetting && resetFrom.current) {
      const rf = resetFrom.current;
      const tn = Math.min(1, (now - rf.t0) / rf.dur + dt / (rf.dur / 1000));
      const k = easeOut(tn);
      const ident = new THREE.Quaternion();
      entries.current.forEach((e, key) => {
        const from = rf.poses.get(key);
        if (!from) return;
        // follow an eased arc: up out of the pile, then down into the slot
        const want = from.p.clone().lerp(e.slot, k);
        want.y += Math.sin(Math.PI * k) * (0.9 + e.index * 0.06);
        const p = e.body.translation();
        e.body.setLinvel({ x: (want.x - p.x) / dt, y: (want.y - p.y) / dt, z: (want.z - p.z) / dt }, true);
        const qWant = from.q.clone().slerp(ident, k);
        const r = e.body.rotation();
        v3.q.copy(qWant).multiply(v3.q2.set(r.x, r.y, r.z, r.w).invert());
        if (v3.q.w < 0) v3.q.set(-v3.q.x, -v3.q.y, -v3.q.z, -v3.q.w);
        const ang = 2 * Math.acos(Math.min(1, v3.q.w));
        const s = Math.sqrt(Math.max(1e-9, 1 - v3.q.w * v3.q.w));
        e.body.setAngvel({ x: ((v3.q.x / s) * ang) / dt, y: ((v3.q.y / s) * ang) / dt, z: ((v3.q.z / s) * ang) / dt }, true);
      });
      return;
    }

    grabs.current.forEach((g) => {
      const e = entries.current.get(g.key);
      if (!e) return;
      const b = e.body;
      const p = b.translation();
      const r = b.rotation();
      v3.q.set(r.x, r.y, r.z, r.w);
      const anchor = v3.a.copy(g.local).applyQuaternion(v3.q).add(new THREE.Vector3(p.x, p.y, p.z));
      const com = b.worldCom();
      const lv = b.linvel();
      const av = b.angvel();
      const rel = v3.b.set(anchor.x - com.x, anchor.y - com.y, anchor.z - com.z);
      const vAnchor = new THREE.Vector3(av.x, av.y, av.z).cross(rel).add(new THREE.Vector3(lv.x, lv.y, lv.z));
      // feed-forward the pointer's own velocity so throws carry
      const err = v3.c.copy(g.target).sub(anchor);
      const desired = err.clone().multiplyScalar(10).addScaledVector(g.vel, 0.85);
      const max = 42;
      if (desired.length() > max) desired.setLength(max);
      const m = b.mass();
      const grip = e.mat.grip;
      const dv = desired.sub(vAnchor).multiplyScalar(0.42 * grip);
      if (gravityRef.current) dv.y += G * dt;
      const impulse = dv.multiplyScalar(m);
      b.applyImpulseAtPoint({ x: impulse.x, y: impulse.y, z: impulse.z * 0.3 }, { x: anchor.x, y: anchor.y, z: anchor.z }, true);
      // tame wild spin while held
      b.setAngvel({ x: av.x * 0.97, y: av.y * 0.97, z: av.z * 0.99 }, true);
      e.applied.add(impulse.divideScalar(m));
      // stretch soft things toward the hand
      if (e.mat.soft > 0) {
        const len = err.length();
        e.deform.target = -Math.min(0.34, len * e.mat.soft * 0.9);
        if (len > 0.01) e.deform.dir.copy(err).normalize().applyQuaternion(v3.q2.copy(v3.q).invert());
      }
      g.vel.multiplyScalar(0.9);
    });
  });

  /* ---- after each step: impacts, squash, sound, the i's dot ---- */
  useAfterPhysicsStep((w) => {
    const dt = w.timestep;
    const now = performance.now();
    if (now < resetUntil.current) {
      entries.current.forEach((e) => {
        const v = e.body.linvel();
        e.prevV.set(v.x, v.y, v.z);
      });
      return;
    }
    const gy = gravityRef.current ? -G : 0;
    entries.current.forEach((e) => {
      const b = e.body;
      if (b.isSleeping()) {
        e.prevV.set(0, 0, 0);
        return;
      }
      const v = b.linvel();
      const dv = new THREE.Vector3(v.x, v.y, v.z).sub(e.prevV).sub(e.applied);
      dv.y -= gy * dt;
      const damp = e.mat.physics.linearDamping;
      dv.addScaledVector(e.prevV, damp * dt);
      const m = dv.length();
      e.prevV.set(v.x, v.y, v.z);
      if (m < 0.9) return;

      if (e.mat.soft > 0) {
        const r = b.rotation();
        const local = dv.clone().normalize().applyQuaternion(v3.q2.set(r.x, r.y, r.z, r.w).invert());
        const kick = Math.min(5, m * e.mat.soft * 0.5);
        if (kick > Math.abs(e.deform.s) * 6) e.deform.dir.copy(local);
        e.deform.v += kick;
      }
      if (m > 1.5 && now - e.lastSound > 75 && e.grabbedBy === 0) {
        e.lastSound = now;
        playImpact(e.mat.voice, (m - 1.3) / 12);
      }
      if ((e.key === "i" || e.key === "i-dot") && m > 17) detachDot();
    });

    // a loose dot set back on its stem snaps home
    const stem = entries.current.get("i");
    const dot = entries.current.get("i-dot");
    if (stem && dot && !joint.current && dot.grabbedBy === 0 && resetUntil.current === 0) {
      const iDef = LETTERS[I_INDEX];
      const c = letterCenter(iDef);
      const r = stem.body.rotation();
      const p = stem.body.translation();
      const home = new THREE.Vector3(iDef.dot!.at[0] - c.x, iDef.dot!.at[1] - c.y, 0)
        .applyQuaternion(v3.q.set(r.x, r.y, r.z, r.w))
        .add(new THREE.Vector3(p.x, p.y, p.z));
      const dp = dot.body.translation();
      if (home.distanceTo(new THREE.Vector3(dp.x, dp.y, dp.z)) < 0.14) attachDot();
    }
  });

  /* ---- squash and stretch, every frame ---- */
  const mtx = useMemo(() => new THREE.Matrix4(), []);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    let springing = false;
    entries.current.forEach((e) => {
      const g = e.group;
      if (!g) return;
      const d = e.deform;
      if (e.mat.soft > 0 || Math.abs(d.s) > 1e-4) {
        const w = 16;
        const zeta = Math.min(1, e.mat.wobble / 20);
        for (let i = 0; i < 2; i++) {
          const h = dt / 2;
          const acc = -w * w * (d.s - d.target) - 2 * zeta * w * d.v;
          d.v += acc * h;
          d.s += d.v * h;
        }
        d.s = Math.max(-0.36, Math.min(0.3, d.s));
        if (Math.abs(d.s - d.target) > 1e-4 || Math.abs(d.v) > 1e-3) springing = true;
      }
      const s = d.s;
      const n = d.dir;
      const a = 1 + s * 0.5;
      const b = -1.5 * s;
      mtx.set(
        a + b * n.x * n.x, b * n.x * n.y, b * n.x * n.z, 0,
        b * n.y * n.x, a + b * n.y * n.y, b * n.y * n.z, 0,
        b * n.z * n.x, b * n.z * n.y, a + b * n.z * n.z, 0,
        0, 0, 0, 1,
      );
      g.matrix.copy(mtx);
      g.matrixWorldNeedsUpdate = true;
    });
    // a wobble can outlast the body's motion, so keep frames coming until it settles
    if (springing) invalidate();
  });

  const ceiling = gravity ? layout.H * 3 + 6 : layout.top;
  const spawnY = gravity ? layout.spawnY : layout.top - 1.3;

  return (
    <>
      <RigidBody key={`${layout.W.toFixed(2)}-${ceiling.toFixed(2)}`} type="fixed" colliders={false}>
        {!floorOpen && <CuboidCollider args={[layout.W * 2, 0.5, 4]} position={[0, -0.5, 0]} friction={0.7} restitution={0.1} />}
        <CuboidCollider args={[0.5, layout.H * 4, 4]} position={[-layout.W / 2 + 0.18 - 0.5, 0, 0]} friction={0.3} />
        <CuboidCollider args={[0.5, layout.H * 4, 4]} position={[layout.W / 2 - 0.18 + 0.5, 0, 0]} friction={0.3} />
        <CuboidCollider args={[layout.W * 2, layout.H * 4, 0.5]} position={[0, 0, -D - 0.5]} friction={0.2} />
        <CuboidCollider args={[layout.W * 2, layout.H * 4, 0.5]} position={[0, 0, D + 0.5]} friction={0.2} />
        <CuboidCollider args={[layout.W * 2, 0.5, 4]} position={[0, ceiling + 0.5, 0]} />
      </RigidBody>

      {/* the table: catches shadows, and dragging it shakes everything */}
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.001, 0]} receiveShadow>
        <planeGeometry args={[layout.W * 3, 8]} />
        <shadowMaterial opacity={0.1} color="#3b2d22" />
      </mesh>
      <mesh position={[0, layout.H, -D - 0.02]} onPointerDown={startShake}>
        <planeGeometry args={[layout.W * 4, layout.H * 4]} />
        <meshBasicMaterial visible={false} />
      </mesh>

      <group key={gen}>
        {LETTERS.slice(0, spawned).map((def, i) => (
          <Letter
            key={def.id}
            def={def}
            index={i}
            matId={assign[i]}
            spawn={layout.slots[i]}
            spawnY={spawnY}
            seed={seed}
            register={register}
            unregister={unregister}
            onGrab={grab}
            onHover={hover}
          />
        ))}
        {spawned > I_INDEX && (
          <Dot
            def={LETTERS[I_INDEX]}
            matId={assign[I_INDEX]}
            slot={layout.dotSlot}
            spawnY={spawnY}
            stemSpawn={layout.slots[I_INDEX]}
            seed={seed}
            register={register}
            unregister={unregister}
            onGrab={grab}
            onHover={hover}
          />
        )}
      </group>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Letter bodies                                                       */
/* ------------------------------------------------------------------ */

type BodyProps = {
  register: (e: Entry) => void;
  unregister: (key: string) => void;
  onGrab: (key: string, ev: ThreeEvent<PointerEvent>) => void;
  onHover: (key: string | null) => void;
};

const newEntry = (key: string, index: number, isDot: boolean, body: RapierRigidBody, mat: MaterialDef, group: THREE.Object3D | null, slot: THREE.Vector3): Entry => ({
  key, index, isDot, body, mat, group,
  deform: { s: 0, v: 0, target: 0, dir: new THREE.Vector3(0, 1, 0) },
  prevV: new THREE.Vector3(), applied: new THREE.Vector3(), external: new THREE.Vector3(), lastSound: 0, grabbedBy: 0,
  slot: slot.clone(), lastTap: { t: 0, x: 0, y: 0 },
});

function useEntry(key: string, index: number, isDot: boolean, mat: MaterialDef, slot: THREE.Vector3, p: BodyProps) {
  const body = useRef<RapierRigidBody>(null);
  const group = useRef<THREE.Group>(null);
  const entry = useRef<Entry | null>(null);
  useEffect(() => {
    if (!body.current) return;
    const e = newEntry(key, index, isDot, body.current, mat, group.current, slot);
    entry.current = e;
    p.register(e);
    return () => p.unregister(key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!entry.current) return;
    const changed = entry.current.mat.id !== mat.id;
    entry.current.mat = mat;
    if (changed) {
      // a little pop so the swap reads as physical
      entry.current.deform.dir.set(0, 1, 0);
      entry.current.deform.v -= 3.2;
      entry.current.body.wakeUp();
    }
  }, [mat]);
  useEffect(() => {
    if (entry.current) entry.current.slot.copy(slot);
  }, [slot]);
  return { body, group };
}

/**
 * The intro drop lands upright enough to read: spin is damped hard for the
 * first moments after a letter spawns, then it gets its own material back.
 */
function useSettle(damping: number) {
  const [settling, setSettling] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setSettling(false), 1800);
    return () => clearTimeout(t);
  }, []);
  return settling ? Math.max(damping, 3.5) : damping;
}

function Letter({ def, index, matId, spawn, spawnY, seed, ...p }: BodyProps & { def: LetterDef; index: number; matId: string; spawn: THREE.Vector3; spawnY: number; seed: number }) {
  const mat = MATERIALS[matId];
  const geom = letterGeom(def, matId, index);
  const colliders = useMemo(() => buildColliders(def, 0.97), [def]);
  const init = useMemo(
    () => ({
      pos: [spawn.x + jit(seed, index * 7) * 0.06, spawnY + (jit(seed, index * 7 + 1) + 0.5) * 0.3, jit(seed, index * 7 + 2) * 0.06] as [number, number, number],
      rot: [jit(seed, index * 7 + 3) * 0.04, jit(seed, index * 7 + 4) * 0.16, jit(seed, index * 7 + 5) * 0.08] as [number, number, number],
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const { body, group } = useEntry(def.id, index, false, mat, spawn, p);
  const ph = mat.physics;
  const angularDamping = useSettle(ph.angularDamping);
  return (
    <RigidBody
      ref={body}
      colliders={false}
      position={init.pos}
      rotation={init.rot}
      linearDamping={ph.linearDamping}
      angularDamping={angularDamping}
      ccd
      canSleep
    >
      {colliders.boxes.map((c, i) => (
        <CuboidCollider
          key={`f${i}`}
          args={c.half}
          position={c.position}
          density={ph.density * 4}
          restitution={ph.restitution}
          friction={ph.friction}
          restitutionCombineRule={ph.restitutionRule ?? 0}
          frictionCombineRule={ph.frictionRule ?? 0}
        />
      ))}
      {colliders.capsules.map((c, i) => (
        <CapsuleCollider
          key={i}
          args={[c.halfHeight, c.radius]}
          position={c.position}
          rotation={c.rotation}
          density={ph.density * c.weight}
          restitution={ph.restitution}
          friction={ph.friction}
          restitutionCombineRule={ph.restitutionRule ?? 0}
          frictionCombineRule={ph.frictionRule ?? 0}
        />
      ))}
      <group ref={group} matrixAutoUpdate={false}>
        <mesh
          geometry={geom}
          material={surfaceFor(matId)}
          dispose={null}
          castShadow
          receiveShadow
          onPointerDown={(ev) => p.onGrab(def.id, ev)}
          onPointerOver={(ev) => {
            ev.stopPropagation();
            p.onHover(def.id);
          }}
          onPointerOut={() => p.onHover(null)}
        />
      </group>
    </RigidBody>
  );
}

function Dot({ def, matId, slot, spawnY, stemSpawn, seed, ...p }: BodyProps & { def: LetterDef; matId: string; slot: THREE.Vector3; spawnY: number; stemSpawn: THREE.Vector3; seed: number }) {
  const mat = MATERIALS[matId];
  const r = def.dot!.r;
  const geom = dotGeom(r, matId);
  const init = useMemo(() => {
    const dy = slot.y - stemSpawn.y;
    return [slot.x + jit(seed, 99) * 0.1, spawnY + dy + 0.6, 0] as [number, number, number];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { body, group } = useEntry("i-dot", I_INDEX, true, mat, slot, p);
  const angularDamping = useSettle(mat.physics.angularDamping);
  const ph = mat.physics;
  return (
    <RigidBody ref={body} colliders={false} position={init} linearDamping={ph.linearDamping} angularDamping={angularDamping} ccd canSleep>
      <BallCollider
        args={[r * 0.97]}
        density={ph.density}
        restitution={ph.restitution}
        friction={ph.friction}
        restitutionCombineRule={ph.restitutionRule ?? 0}
        frictionCombineRule={ph.frictionRule ?? 0}
      />
      <group ref={group} matrixAutoUpdate={false}>
        <mesh
          geometry={geom}
          material={surfaceFor(matId)}
          dispose={null}
          castShadow
          receiveShadow
          onPointerDown={(ev) => p.onGrab("i-dot", ev)}
          onPointerOver={(ev) => {
            ev.stopPropagation();
            p.onHover("i-dot");
          }}
          onPointerOut={() => p.onHover(null)}
        />
      </group>
    </RigidBody>
  );
}
