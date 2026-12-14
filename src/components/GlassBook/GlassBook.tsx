"use client";

import { Canvas } from "@react-three/fiber";
import { Suspense } from "react";
import * as THREE from "three";
import Scene, { CAM_FOV, WALL } from "./Scene";
import styles from "./GlassBook.module.css";

type Props = {
  variant?: "full" | "embed";
  className?: string;
};

/**
 * Glass book. Seafoam-edged glass sheets stitched at the spine, resting on an
 * acrylic lectern. Each page prints one line, so the closed stack reads as one
 * passage in depth and every line drops its shadow on the sheets below. Drag a
 * page or tap either side to turn it. Renders only while something moves.
 */
export default function GlassBook({ variant = "full", className }: Props) {
  return (
    <div className={`${styles.root} ${className ?? ""}`} style={{ background: WALL }}>
      <Canvas
        className={styles.canvas}
        frameloop="demand"
        shadows="percentage"
        dpr={variant === "embed" ? [1, 1.25] : [1, 2]}
        camera={{ fov: CAM_FOV, near: 0.1, far: 60 }}
        gl={{ antialias: true }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.NeutralToneMapping;
          gl.toneMappingExposure = 1;
        }}
      >
        <Suspense fallback={null}>
          <Scene variant={variant} />
        </Suspense>
      </Canvas>
    </div>
  );
}
