"use client";

import { useState } from "react";
import ShaderCanvas from "./ShaderCanvas";
import { FRAG } from "./shader";
import { DOTS_FRAG } from "./dots";
import { SEA_FRAG } from "./sea";
import { SEA_DOTS_FRAG } from "./seaDots";
import { typewriter } from "./font";
import styles from "./GoldenWater.module.css";

// Two water pieces side by side: the lake seen through dark leaves (left) and
// a square close-up of the sea in sun (right), in the same cool palette, with
// one Light and one Wind control for both.
export default function GoldenWater() {
  const [light, setLight] = useState(1);
  const [wind, setWind] = useState(1);

  return (
    <div className={styles.full}>
      <div className={styles.pair}>
        <div className={`${styles.controls} ${typewriter.className}`}>
          <label className={styles.row}>
            <span className={styles.label}>Light</span>
            <input className={styles.range} type="range" min={0} max={2} step={0.01} value={light} onChange={(e) => setLight(Number(e.target.value))} />
          </label>
          <label className={styles.row}>
            <span className={styles.label}>Wind</span>
            <input className={styles.range} type="range" min={0} max={2} step={0.01} value={wind} onChange={(e) => setWind(Number(e.target.value))} />
          </label>
        </div>
        <ShaderCanvas
          className={styles.lake}
          frag={FRAG}
          dots={DOTS_FRAG}
          light={light}
          wind={wind}
          label="Late sun glittering on a lake, seen through dark silhouettes of trees and leaves, a wooden dock behind"
        />
        <ShaderCanvas
          className={styles.sea}
          frag={SEA_FRAG}
          dots={SEA_DOTS_FRAG}
          light={light}
          wind={wind}
          label="A close-up of the open sea in sun, teal waves covered in white glitter"
        />
      </div>
    </div>
  );
}
