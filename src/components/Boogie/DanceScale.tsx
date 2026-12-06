"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import styles from "./DanceScale.module.css";

/*
  DANCE SCALE
  -----------
  A hairline track with three stops. Drag the knob: it follows the finger 1:1,
  gets pulled into a stop as it comes near (the magnet), and settles on the
  nearest stop when you let go, on the ease-out. The first stop is the groove,
  the middle stop is the second gear. The third stop has no move yet, so it is
  dimmed and the knob resists past the middle and settles back.
*/

const WIDTH = 240;
const STOPS = [0, WIDTH / 2, WIDTH];
/** how many stops are live, left to right */
const LIVE = 2;
/** how close the knob has to come before a stop pulls it in */
const MAGNET = 24;

type Props = { value: 0 | 1; onChange: (v: 0 | 1) => void };

function shape(raw: number) {
  const last = STOPS[LIVE - 1];
  /* rubber band past the ends */
  let x = raw < 0 ? raw * 0.2 : raw > last ? last + (raw - last) * 0.2 : raw;
  x = Math.max(-16, Math.min(last + 32, x));
  /* the magnet: within reach of a live stop, the knob is drawn onto it */
  for (let i = 0; i < LIVE; i++) {
    const d = x - STOPS[i];
    if (Math.abs(d) < MAGNET) return STOPS[i] + d * (Math.abs(d) / MAGNET);
  }
  return x;
}
function nearest(x: number): 0 | 1 {
  let best = 0;
  for (let i = 1; i < LIVE; i++) if (Math.abs(x - STOPS[i]) < Math.abs(x - STOPS[best])) best = i;
  return best as 0 | 1;
}

export default function DanceScale({ value, onChange }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ px: number; x0: number } | null>(null);
  const [dragX, setDragX] = useState<number | null>(null);
  const [settling, setSettling] = useState(false);
  const x = dragX ?? STOPS[value];

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    if (!track) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const left = track.getBoundingClientRect().left;
    const local = e.clientX - left;
    /* grabbing the knob keeps its offset; pressing the track takes the knob to the finger */
    const onKnob = Math.abs(local - STOPS[value]) < 22;
    const x0 = onKnob ? STOPS[value] : local;
    drag.current = { px: e.clientX, x0 };
    setSettling(false);
    setDragX(shape(x0));
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    setDragX(shape(d.x0 + e.clientX - d.px));
  };
  const onUp = () => {
    if (!drag.current) return;
    drag.current = null;
    const next = nearest(x);
    setSettling(true);
    setDragX(null);
    if (next !== value) onChange(next);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    /* keyboard moves are instant, no settle animation */
    setSettling(false);
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      if (value < LIVE - 1) onChange(1);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      if (value > 0) onChange(0);
    }
  };

  return (
    <div
      className={styles.scale}
      role="slider"
      tabIndex={0}
      aria-label="Dance"
      aria-valuemin={1}
      aria-valuemax={LIVE}
      aria-valuenow={value + 1}
      aria-valuetext={value ? "Breakdown" : "Groove"}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onKeyDown={onKey}
    >
      <div ref={trackRef} className={styles.track} style={{ width: WIDTH }}>
        {STOPS.map((s, i) => (
          <span key={s} className={`${styles.stop} ${i >= LIVE ? styles.off : ""}`} style={{ left: s }} />
        ))}
        <span
          className={`${styles.knob} ${settling ? styles.settle : ""}`}
          style={{ transform: `translateX(${x}px)` }}
          onTransitionEnd={() => setSettling(false)}
        />
      </div>
    </div>
  );
}
