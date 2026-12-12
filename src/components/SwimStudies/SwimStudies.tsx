"use client";

import { useState } from "react";
import SwimPanel from "./SwimPanel";
import { FRAG_UNDER } from "./under";
import { FRAG_FLOAT } from "./float";
import { typewriter } from "./font";
import styles from "./SwimStudies.module.css";

// Two of Seong Ryul's swimming watercolours, rebuilt side by side in the
// molecule-dot style, sharing one Light and one Water control.
export default function SwimStudies() {
  const [light, setLight] = useState(1);
  const [water, setWater] = useState(1);

  return (
    <div className={styles.full}>
      <div className={styles.pair}>
        <div className={`${styles.controls} ${typewriter.className}`}>
          <label className={styles.row}>
            <span className={styles.label}>Light</span>
            <input
              className={styles.range}
              type="range"
              min={0}
              max={2}
              step={0.01}
              value={light}
              onChange={(e) => setLight(Number(e.target.value))}
            />
          </label>
          <label className={styles.row}>
            <span className={styles.label}>Water</span>
            <input
              className={styles.range}
              type="range"
              min={0}
              max={2}
              step={0.01}
              value={water}
              onChange={(e) => setWater(Number(e.target.value))}
            />
          </label>
        </div>
        <SwimPanel frag={FRAG_UNDER} light={light} water={water} label="A swimmer arched backwards underwater, seen from below" />
        <SwimPanel frag={FRAG_FLOAT} light={light} water={water} label="A swimmer floating on her back, seen from above" />
      </div>
    </div>
  );
}
