"use client";

import { useRef, useState } from "react";
import { paperSize, useViewport } from "./CrumpledNote";
import Shell from "./Shell";
import { reduced, tween, useToday } from "./today";

/*
 * 3 · Folded note. The page is folded the way a note is passed in class: in
 * half top to bottom, in half again side to side, and once more. Each tap
 * opens one fold, last fold first, in 3D, hinged on its real crease.
 *
 * The sheet is 2 columns by 4 rows of cells. Every cell carries the folds
 * that moved it, composed in the order they were made, each a rotation about
 * a crease that sits on the unmoved corner cell, so the creases never move.
 * A folded flap is nudged in z so it always lands on top of what it covers.
 */

type Fold = { axis: "x" | "y"; at: (w: number, h: number) => number; moves: (r: number, c: number) => boolean; sign: 1 | -1 };

const FOLDS: Fold[] = [
  // bottom half up over the top half
  { axis: "x", at: (_, h) => h / 2, moves: (r) => r >= 2, sign: 1 },
  // right half over the left
  { axis: "y", at: (w) => w / 2, moves: (_, c) => c === 1, sign: -1 },
  // the lower quarter up once more
  { axis: "x", at: (_, h) => h / 4, moves: (r) => r === 1 || r === 2, sign: 1 },
];

const EPS = 0.8;
// stack thickness before each fold, in EPS: 0, 1, 3
const THICK = [0, 1, 3];

// centre of what you can see after k folds are open
const centres = (w: number, h: number) => [
  [w / 4, h / 8, w / 2, h / 4],
  [w / 4, h / 4, w / 2, h / 2],
  [w / 2, h / 4, w, h / 2],
  [w / 2, h / 2, w, h],
];

const CELLS = Array.from({ length: 8 }, (_, i) => ({ r: Math.floor(i / 2), c: i % 2 }));

export default function FoldedNote() {
  const aff = useToday();
  const vp = useViewport();
  // fold angles, in fold order; 180 is folded shut
  const [ang, setAng] = useState<[number, number, number]>([180, 180, 180]);
  const [opened, setOpened] = useState(0);
  const busy = useRef(false);
  const done = opened === 3 && ang.every((a) => a === 0);

  const size = vp.w ? paperSize(aff, Math.min(vp.w - 48, 380), vp.h * 0.62) : null;

  const open = () => {
    if (busy.current || opened >= 3) return;
    const fold = 2 - opened; // last fold first
    const next = opened + 1;
    const set = (v: number) =>
      setAng((a) => {
        const b = [...a] as [number, number, number];
        b[fold] = v;
        return b;
      });
    setOpened(next);
    if (reduced()) return set(0);
    busy.current = true;
    tween(180, 0, 620, set, () => (busy.current = false));
  };

  if (!size) return <Shell n={3} hint="Tap to unfold" done={false} onAgain={() => {}}>{null}</Shell>;

  const { w, h, pad } = size;
  const cw = w / 2;
  const ch = h / 4;

  // how far through the current fold we are, for centring and tilt
  const doing = opened > 0 ? 2 - (opened - 1) : -1;
  const k = doing >= 0 ? 1 - ang[doing] / 180 : 0;
  const from = centres(w, h)[Math.max(0, opened - 1)];
  const to = centres(w, h)[opened];
  const c = opened === 0 ? to : from.map((v, i) => v + (to[i] - v) * k);
  const [vx, vy, vw, vh] = c;
  const progress = (opened - 1 + k) / 3;
  const tilt = 16 * (1 - Math.max(0, progress));

  const sheet = (
    <div style={{ position: "absolute", width: w, height: h, background: "#fbfaf6" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={aff.src} alt="" draggable={false} style={{ position: "absolute", left: pad, top: pad, width: w - pad * 2, height: h - pad * 2, objectFit: "contain" }} />
    </div>
  );

  return (
    <Shell
      n={3}
      hint={opened === 0 ? "Tap to unfold" : opened < 3 ? `${3 - opened} more` : "Tap to unfold"}
      done={done}
      onAgain={() => {
        setAng([180, 180, 180]);
        setOpened(0);
      }}
    >
      <div
        role="button"
        tabIndex={0}
        aria-label={done ? aff.alt : "Unfold the note"}
        onClick={open}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            open();
          }
        }}
        style={{ width: w, height: h, perspective: 1600, cursor: done ? "default" : "pointer", outline: "none" }}
      >
        <div
          style={{
            position: "relative",
            width: w,
            height: h,
            transformStyle: "preserve-3d",
            transform: `translate(${w / 2 - vx}px, ${h / 2 - vy}px) rotateX(${tilt}deg)`,
            transformOrigin: `${vx}px ${vy}px`,
          }}
        >
          {/* soft shadow under whatever is open */}
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              left: vx - vw / 2,
              top: vy - vh / 2,
              width: vw,
              height: vh,
              boxShadow: "0 0 0 1px rgba(0,0,0,.04), 0 2px 4px rgba(20,23,27,.06), 0 16px 32px -8px rgba(20,23,27,.18)",
              transform: "translateZ(-1px)",
            }}
          />
          {done ? (
            <div style={{ position: "absolute", inset: 0, outline: "1px solid rgba(0,0,0,.1)", outlineOffset: -1 }}>{sheet}</div>
          ) : (
            CELLS.map(({ r, c }) => {
              const parts: string[] = [];
              let shade = 0;
              // compose last fold outermost: F3 F2 F1 translate(cell)
              for (let i = 2; i >= 0; i--) {
                const f = FOLDS[i];
                if (!f.moves(r, c)) continue;
                const a = ang[i];
                const at = f.at(w, h);
                const z = -(2 * THICK[i] + 1) * EPS * (a / 180);
                const tr = f.axis === "x" ? `0px, ${at}px` : `${at}px, 0px`;
                const ntr = f.axis === "x" ? `0px, ${-at}px` : `${-at}px, 0px`;
                const rot = f.axis === "x" ? `rotateX(${f.sign * a}deg)` : `rotateY(${f.sign * a}deg)`;
                parts.push(`translate3d(${tr}, 0px) ${rot} translate3d(${ntr}, 0px) translateZ(${z}px)`);
                shade += Math.sin((a * Math.PI) / 180) * 0.2;
              }
              parts.push(`translate(${c * cw}px, ${r * ch}px)`);
              const face = {
                position: "absolute" as const,
                inset: 0,
                width: cw + 0.5,
                height: ch + 0.5,
                overflow: "hidden" as const,
                backfaceVisibility: "hidden" as const,
                WebkitBackfaceVisibility: "hidden" as const,
              };
              return (
                <div
                  key={`${r}${c}`}
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    width: cw,
                    height: ch,
                    transformOrigin: "0 0",
                    transformStyle: "preserve-3d",
                    transform: parts.join(" "),
                  }}
                >
                  <div style={face}>
                    <div style={{ position: "absolute", left: -c * cw, top: -r * ch }}>{sheet}</div>
                    <div style={{ position: "absolute", inset: 0, background: "#14171b", opacity: shade }} />
                  </div>
                  <div
                    style={{
                      ...face,
                      transform: "rotateY(180deg)",
                      background: "linear-gradient(160deg, #f6f4ee, #ebe7de)",
                      boxShadow: "inset 0 0 0 0.5px rgba(20,23,27,.08)",
                    }}
                  />
                </div>
              );
            })
          )}
        </div>
      </div>
    </Shell>
  );
}
