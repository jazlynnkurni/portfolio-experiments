"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import CrumpledNote, { paperSize, useViewport } from "./CrumpledNote";
import Shell from "./Shell";
import { reduced, tween, useToday } from "./today";
import s from "./fortuneTeller.module.css";

/*
 * 2 · Fortune teller. The folded paper square kids work with their fingers.
 * Tap three times and it pinches open one way, then the other, then the
 * first again. Then it opens out to its four inside flaps. Lift one and a
 * crumpled note sits in the pocket under it; take it and it smooths flat.
 */

type Stage = "closed" | "ns" | "ew" | "open" | "lifted" | "note";
const FLAPS = ["top", "right", "bottom", "left"] as const;
type Flap = (typeof FLAPS)[number];

// where the pocket under each flap sits, as a fraction of the square
const POCKET: Record<Flap, [number, number]> = {
  top: [0.5, 0.22],
  right: [0.78, 0.5],
  bottom: [0.5, 0.78],
  left: [0.22, 0.5],
};

export default function FortuneTeller() {
  const aff = useToday();
  const vp = useViewport();
  const [stage, setStage] = useState<Stage>("closed");
  const [pinches, setPinches] = useState(0);
  const [flap, setFlap] = useState<Flap | null>(null);
  const [k, setK] = useState(0); // note rising, 0 in the pocket, 1 flat in front
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const S = vp.w ? Math.min(vp.w - 48, 300) : 0;
  const paper = vp.w ? paperSize(aff, Math.min(vp.w - 48, 380), vp.h * 0.62) : null;

  const pinch = () => {
    if (stage !== "closed" && stage !== "ns" && stage !== "ew") return;
    if (pinches >= 3) return;
    const n = pinches + 1;
    setPinches(n);
    const dir: Stage = n % 2 ? "ns" : "ew";
    if (stage === "closed") setStage(dir);
    else {
      setStage("closed");
      later(() => setStage(dir), 150);
    }
    // after the third, a beat, then it opens out
    if (n === 3) later(() => setStage("open"), stage === "closed" ? 650 : 800);
  };

  const lift = (f: Flap) => {
    if (stage !== "open") return;
    setFlap(f);
    setStage("lifted");
  };

  const take = () => {
    if (stage !== "lifted") return;
    setStage("note");
    if (reduced()) return setK(1);
    tween(0, 1, 900, setK);
  };

  const again = () => {
    timers.current.forEach(clearTimeout);
    setStage("closed");
    setPinches(0);
    setFlap(null);
    setK(0);
  };

  const done = stage === "note" && k >= 1;
  const hint =
    stage === "open" ? "Pick a flap" : stage === "lifted" ? "Take the note" : pinches === 0 ? "Tap to pinch it, three times" : pinches < 3 ? `${3 - pinches} more` : "";

  if (!S || !paper) return <Shell n={2} hint="" done={false} onAgain={again}>{null}</Shell>;

  const g = Math.round(S * 0.085);
  const pocket = flap ? POCKET[flap] : [0.5, 0.5];
  // the note's centre goes from the pocket to the middle of the stage
  const nx = (pocket[0] - 0.5) * S * (1 - k);
  const ny = (pocket[1] - 0.5) * S * (1 - k);
  const fitBall = (S * 0.3) / (0.36 * 0.9 * Math.min(paper.w, paper.h));
  const noteScale = fitBall + (1 - fitBall) * k;
  const noteP = Math.min(1, Math.max(0, (k - 0.12) / 0.88));

  return (
    <Shell n={2} hint={hint} done={done} onAgain={again}>
      <div className={s.scene} style={{ "--S": `${S}px`, "--g": `${g}px` } as CSSProperties}>
        <div className={s.teller} data-stage={stage} data-gone={stage === "note" ? "" : undefined}>
          <div className={s.shadow} aria-hidden="true" />

          {/* the inside: a pocket under four flaps, seen through the gaps */}
          <div className={s.inside}>
            <div className={s.pocket} aria-hidden="true" />
            {FLAPS.map((f, i) => (
              <button
                key={f}
                type="button"
                className={s.flap}
                data-flap={f}
                data-up={flap === f ? "" : undefined}
                data-dim={flap && flap !== f ? "" : undefined}
                disabled={stage !== "open"}
                tabIndex={stage === "open" ? 0 : -1}
                aria-label={`Flap ${i + 1}`}
                onClick={() => lift(f)}
              >
                <span className={s.pips} aria-hidden="true">
                  {Array.from({ length: i + 1 }, (_, j) => (
                    <i key={j} />
                  ))}
                </span>
              </button>
            ))}
            <div className={s.dark} aria-hidden="true" />
          </div>

          {/* the four outside petals */}
          {(["tl", "tr", "bl", "br"] as const).map((q) => (
            <div key={q} className={s.petal} data-q={q} aria-hidden="true" />
          ))}

          {/* the whole closed square is one tap target while pinching */}
          {(stage === "closed" || stage === "ns" || stage === "ew") && (
            <button type="button" className={s.hit} aria-label="Pinch the fortune teller" onClick={pinch} />
          )}
        </div>

        {flap && (
          <div
            className={s.note}
            data-in={stage === "lifted" || stage === "note" ? "" : undefined}
            style={{ transform: `translate(${nx}px, ${ny}px) scale(${noteScale})`, zIndex: stage === "note" ? 4 : 1 }}
          >
            <button
              type="button"
              className={s.take}
              disabled={stage !== "lifted"}
              aria-label={done ? aff.alt : "Take the note"}
              onClick={take}
            >
              <CrumpledNote aff={aff} {...paper} p={noteP} seed={11} />
            </button>
          </div>
        )}
      </div>
    </Shell>
  );
}
