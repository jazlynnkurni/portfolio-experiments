"use client";

import { Canvas } from "@react-three/fiber";
import { Suspense, useCallback, useRef, useState } from "react";
import * as THREE from "three";
import { COLLECTIONS, POOL } from "./materials";
import Scene, { PAPER, type SceneApi } from "./Scene";
import { setMuted, unlockAudio } from "./sound";
import styles from "./ChillaxYo.module.css";

type Props = {
  variant?: "full" | "embed";
  /** which material collection to start from */
  collection?: keyof typeof COLLECTIONS;
  className?: string;
};

const shuffle = <T,>(a: T[]) => {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

/** a label that swaps text without shifting its neighbours */
function Swap({ on, a, b }: { on: boolean; a: string; b: string }) {
  return (
    <span className={styles.swap}>
      <span aria-hidden={!on} style={{ visibility: on ? "visible" : "hidden" }}>{a}</span>
      <span aria-hidden={on} style={{ visibility: on ? "hidden" : "visible" }}>{b}</span>
    </span>
  );
}

export default function ChillaxYo({ variant = "full", collection = "final", className }: Props) {
  const [gen, setGen] = useState(0);
  const [assign, setAssign] = useState<string[]>(() => COLLECTIONS[collection] ?? COLLECTIONS.final);
  const [gravity, setGravity] = useState(true);
  const [sound, setSound] = useState(variant === "full");
  const api = useRef<SceneApi | null>(null);

  const cycle = useCallback((index: number) => {
    setAssign((cur) => {
      const used = new Set(cur);
      const fresh = POOL.filter((m) => !used.has(m));
      const options = fresh.length ? fresh : POOL.filter((m) => m !== cur[index]);
      const next = cur.slice();
      next[index] = options[Math.floor(Math.random() * options.length)];
      return next;
    });
  }, []);

  const toggleSound = () => {
    unlockAudio();
    setSound((s) => {
      setMuted(s);
      return !s;
    });
  };

  return (
    <div className={`${styles.root} ${className ?? ""}`} style={{ background: PAPER }}>
      <Canvas
        className={styles.canvas}
        frameloop="demand"
        shadows="soft"
        dpr={variant === "embed" ? [1, 1.25] : [1, 1.75]}
        camera={{ fov: 20, position: [0, 2, 30], near: 1, far: 100 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.NeutralToneMapping;
          gl.toneMappingExposure = 1;
          if (variant === "full") setMuted(false);
          else setMuted(true);
        }}
      >
        <Suspense fallback={null}>
          <Scene gen={gen} assign={assign} gravity={gravity} apiRef={api} onCycle={cycle} />
        </Suspense>
      </Canvas>

      {variant === "full" && (
        <div className={styles.controls}>
          <button type="button" onClick={() => api.current?.reset()}>Reset</button>
          <button type="button" onClick={() => setAssign((cur) => shuffle(POOL).slice(0, cur.length))}>Shuffle materials</button>
          <button type="button" onClick={() => api.current?.dropAgain(() => setGen((g) => g + 1))}>Drop again</button>
          <button type="button" aria-pressed={!gravity} onClick={() => setGravity((g) => !g)}>
            <Swap on={gravity} a="Gravity on" b="Gravity off" />
          </button>
          <button type="button" aria-pressed={!sound} onClick={toggleSound}>
            <Swap on={sound} a="Sound on" b="Sound off" />
          </button>
          <button type="button" onClick={() => api.current?.save()}>Save PNG</button>
        </div>
      )}
    </div>
  );
}
