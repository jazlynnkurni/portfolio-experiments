"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { paperSize, useViewport } from "./CrumpledNote";
import Shell from "./Shell";
import { mix, num, rgb, rgba, type Token } from "./system";
import { reduced, tween, useToday, type Affirmation } from "./today";
import "./system.css";

/*
 * 3 · Folded note. The page is folded the way a note is passed in class: in
 * half top to bottom, in half again side to side, and once more. Each tap
 * opens one fold, last fold first, in 3D, hinged on its real crease.
 *
 * The sheet is 2 columns by 4 rows of cells. Every cell carries the folds
 * that moved it, composed in the order they were made, each a rotation about
 * a crease that sits on the unmoved corner cell, so the creases never move.
 * A folded flap is nudged in z so it always lands on top of what it covers.
 *
 * The fold model, the crumpled outside and the printed inside are exported:
 * the cookie (1 and 6) builds the same note in WebGL from them, so both are
 * one object.
 */

export type Fold = { axis: "x" | "y"; at: (w: number, h: number) => number; moves: (r: number, c: number) => boolean; sign: 1 | -1 };

export const FOLDS: Fold[] = [
  // bottom half up over the top half
  { axis: "x", at: (_, h) => h / 2, moves: (r) => r >= 2, sign: 1 },
  // right half over the left
  { axis: "y", at: (w) => w / 2, moves: (_, c) => c === 1, sign: -1 },
  // the lower quarter up once more
  { axis: "x", at: (_, h) => h / 4, moves: (r) => r === 1 || r === 2, sign: 1 },
];

export const EPS = 0.8;
// stack thickness before each fold, in EPS: 0, 1, 3
export const THICK = [0, 1, 3];

// centre of what you can see after k folds are open: cx, cy, width, height
export const centres = (w: number, h: number) => [
  [w / 4, h / 8, w / 2, h / 4],
  [w / 4, h / 4, w / 2, h / 2],
  [w / 2, h / 4, w, h / 2],
  [w / 2, h / 2, w, h],
];

/** the visible box at a continuous progress p, 0 (closed) to 3 (open) */
export function visibleAt(w: number, h: number, p: number) {
  const cs = centres(w, h);
  const i = Math.min(2, Math.max(0, Math.floor(p)));
  const k = Math.min(1, Math.max(0, p - i));
  return cs[i].map((v, j) => v + (cs[i + 1][j] - v) * k) as [number, number, number, number];
}

export const CELLS = Array.from({ length: 8 }, (_, i) => ({ r: Math.floor(i / 2), c: i % 2 }));

/**
 * The outside of the note, crumpled the same way the slip in the cookie is:
 * short straight creases crossing at random, each a sharp ridge or valley
 * that tapers out at its ends, summed into a height field and lit from the top left, so every facet is flat and
 * every crease is a hard line. Warm paper white, a little grain. Drawn once
 * on a canvas at twice the size, on the client.
 */
export function crumpleCanvas(w: number, h: number) {
  const S = 2;
  const W = Math.round(w * S);
  const H = Math.round(h * S);
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  const img = g.createImageData(W, H);
  let seed = 31;
  const r = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  // many short creases that taper out at both ends, crossing at random
  const GX = new Float32Array(W * H);
  const GY = new Float32Array(W * H);
  const n = Math.round((w * h) / 900);
  for (let k = 0; k < n; k++) {
    const a = r() * Math.PI;
    const nx = Math.cos(a);
    const ny = Math.sin(a);
    const cx = r() * W;
    const cy = r() * H;
    const width = (3 + r() * 11) * S;
    const len = (20 + r() * 90) * S;
    const slope = (r() < 0.5 ? -1 : 1) * (0.06 + r() * 0.2);
    const ext = len + width;
    const x0 = Math.max(0, Math.floor(cx - ext));
    const x1 = Math.min(W - 1, Math.ceil(cx + ext));
    const y0 = Math.max(0, Math.floor(cy - ext));
    const y1 = Math.min(H - 1, Math.ceil(cy + ext));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const d = dx * nx + dy * ny;
        if (Math.abs(d) >= width) continue;
        const along = Math.abs(-dx * ny + dy * nx);
        if (along >= len) continue;
        const taper = 1 - along / len;
        const s = (d > 0 ? -slope : slope) * taper;
        const i = y * W + x;
        GX[i] += s * nx;
        GY[i] += s * ny;
      }
    }
  }
  // light from the top left, a little above
  const ll = Math.hypot(-0.45, -0.55, 0.7);
  const lx = -0.45 / ll, ly = -0.55 / ll, lz = 0.7 / ll;
  const [pr, pg, pb] = rgb("--aff-sheet-outside");
  for (let i = 0; i < W * H; i++) {
    const gx = GX[i];
    const gy = GY[i];
    const shade = (-gx * lx - gy * ly + lz) / Math.hypot(gx, gy, 1) / lz;
    const grain = (r() - 0.5) * 5;
    const k = Math.min(1.03, 0.78 + 0.22 * shade);
    const p = i * 4;
    img.data[p] = Math.min(255, pr * k + grain);
    img.data[p + 1] = Math.min(255, pg * k + grain);
    img.data[p + 2] = Math.min(255, pb * k + grain);
    img.data[p + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return cv;
}

const crumplePaper = (w: number, h: number) => `url(${crumpleCanvas(w, h).toDataURL("image/jpeg", 0.9)})`;

// paper grain: fine fractal noise, tiled
const GRAIN_SRC = `data:image/svg+xml;utf8,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.08  0 0 0 0 0.07  0 0 0 0 0.06  0 0 0 0.55 0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>",
)}`;
const GRAIN = `url("${GRAIN_SRC}")`;
const GRAIN_OPACITY = 0.35;

/*
 * Where the note was folded it stays creased. Three valleys, each a soft
 * dark groove with a lit lip, at the half, the quarter and the middle
 * column; one mountain, a bright ridge with a shadow under it, at three
 * quarters (that crease met back to back). Each of the eight panels tents a
 * little toward its creases, so the sheet never quite lies flat.
 *
 * Written once as data, drawn by CSS (the HTML note) and by canvas (the
 * WebGL note), so the two can never drift.
 */
type Role = "shade" | "highlight";
const ROLE: Record<Role, Token> = { shade: "--aff-shade", highlight: "--aff-highlight" };
type Stop = [at: number, role: Role, alpha: number];

const VALLEY: Stop[] = [[-7, "shade", 0], [-2, "shade", 0.05], [0, "shade", 0.2], [1, "highlight", 0.35], [3, "highlight", 0.08], [6, "highlight", 0]];
const MOUNTAIN: Stop[] = [[-4, "highlight", 0], [-2, "highlight", 0.12], [0, "highlight", 0.45], [1, "shade", 0.16], [4, "shade", 0.05], [8, "shade", 0]];
// tents, in percent of the panel: rows top to bottom, then columns
const TENT_ROWS: Stop[][] = [
  [[40, "shade", 0], [100, "shade", 0.045]],
  [[0, "shade", 0.03], [45, "shade", 0], [100, "shade", 0.05]],
  [[0, "shade", 0.05], [55, "shade", 0], [100, "highlight", 0.04]],
  [[0, "highlight", 0.05], [40, "shade", 0]],
];
const TENT_COLS: Stop[][] = [
  [[55, "shade", 0], [100, "shade", 0.04]],
  [[0, "shade", 0.035], [45, "shade", 0]],
];

/** the four crease lines: direction, where, and which profile, top layer first */
const creaseLines = (w: number, h: number) =>
  [
    { dir: "y", at: h / 4, stops: VALLEY },
    { dir: "y", at: h / 2, stops: VALLEY },
    { dir: "y", at: (h / 4) * 3, stops: MOUNTAIN },
    { dir: "x", at: w / 2, stops: VALLEY },
  ] as const;

const cssGradient = (side: string, stops: Stop[], at: number | null) =>
  `linear-gradient(${side}, ${stops.map(([o, r, a]) => `${mix(ROLE[r], a * 100)} ${at === null ? `${o}%` : `${at + o}px`}`).join(", ")})`;

export function Creases({ w, h }: { w: number; h: number }) {
  const ch = h / 4;
  const cw = w / 2;
  return (
    <div aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {TENT_ROWS.map((r, i) =>
        TENT_COLS.map((c, j) => (
          <div
            key={`${i}${j}`}
            style={{ position: "absolute", left: j * cw, top: i * ch, width: cw, height: ch, backgroundImage: `${cssGradient("to bottom", r, null)}, ${cssGradient("to right", c, null)}` }}
          />
        )),
      )}
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: creaseLines(w, h)
            .map((l) => cssGradient(l.dir === "y" ? "to bottom" : "to right", l.stops, l.at))
            .join(", "),
        }}
      />
      <div style={{ position: "absolute", inset: 0, backgroundImage: GRAIN, opacity: GRAIN_OPACITY, mixBlendMode: "multiply" }} />
    </div>
  );
}

const load = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = no;
    im.src = src;
  });

/**
 * The printed inside of the note on a canvas at scale S: paper, the image
 * inset by its margin and fitted whole, the panels' tents, the creases, the
 * grain, and the paper's edge. The same sheet the HTML note shows.
 */
/**
 * The grain for the canvas sheet, made from pixels rather than the SVG the
 * HTML note uses: Safari will not paint an SVG data image into a canvas that
 * then goes to WebGL, so on iPhone the note came out blank. Warm dark specks
 * at the same strength, 160px tile, the same every time.
 */
let grainTile: HTMLCanvasElement | null = null;
function grainCanvas() {
  if (grainTile) return grainTile;
  const N = 160;
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const g = c.getContext("2d")!;
  const img = g.createImageData(N, N);
  let seed = 9;
  const r = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const [cr, cg, cb] = [0.08, 0.07, 0.06].map((v) => Math.round(v * 255));
  for (let i = 0; i < N * N; i++) {
    const p = i * 4;
    img.data[p] = cr;
    img.data[p + 1] = cg;
    img.data[p + 2] = cb;
    // fractal noise sits near the middle; so does the average of two draws
    img.data[p + 3] = Math.round(((r() + r()) / 2) * 0.55 * 255);
  }
  g.putImageData(img, 0, 0);
  grainTile = c;
  return c;
}

export async function paintSheet(cv: HTMLCanvasElement, aff: Affirmation, size: { w: number; h: number; pad: number }, S: number) {
  const { w, h, pad } = size;
  const im = await load(aff.src);
  const grain = grainCanvas();
  cv.width = Math.round(w * S);
  cv.height = Math.round(h * S);
  const g = cv.getContext("2d")!;
  g.setTransform(S, 0, 0, S, 0, 0);
  g.fillStyle = rgba("--aff-sheet", 1);
  g.fillRect(0, 0, w, h);
  // the image, whole, centred in the printed area
  const bw = w - pad * 2;
  const bh = h - pad * 2;
  const k = Math.min(bw / im.naturalWidth, bh / im.naturalHeight);
  const iw = im.naturalWidth * k;
  const ih = im.naturalHeight * k;
  g.imageSmoothingQuality = "high";
  g.drawImage(im, pad + (bw - iw) / 2, pad + (bh - ih) / 2, iw, ih);

  const band = (x: number, y: number, bw2: number, bh2: number, vertical: boolean, stops: Stop[], at: number | null) => {
    const len = vertical ? bh2 : bw2;
    const gr = vertical ? g.createLinearGradient(0, y, 0, y + len) : g.createLinearGradient(x, 0, x + len, 0);
    // CSS holds the first and last colour past the end stops; so does canvas
    for (const [o, r, a] of stops) gr.addColorStop(Math.min(1, Math.max(0, at === null ? o / 100 : (at + o) / len)), rgba(ROLE[r], a));
    g.fillStyle = gr;
    g.fillRect(x, y, bw2, bh2);
  };
  const cw = w / 2;
  const ch = h / 4;
  TENT_ROWS.forEach((r, i) =>
    TENT_COLS.forEach((c, j) => {
      band(j * cw, i * ch, cw, ch, false, c, null);
      band(j * cw, i * ch, cw, ch, true, r, null);
    }),
  );
  for (const l of [...creaseLines(w, h)].reverse()) band(0, 0, w, h, l.dir === "y", l.stops, l.at);
  g.globalAlpha = GRAIN_OPACITY;
  g.globalCompositeOperation = "multiply";
  g.fillStyle = g.createPattern(grain, "repeat")!;
  g.fillRect(0, 0, w, h);
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
  // the paper's edge: one hairline, inside
  g.strokeStyle = rgba("--aff-palette-black", num("--aff-line-alpha"));
  g.lineWidth = 1 / S;
  g.strokeRect(0.5 / S, 0.5 / S, w - 1 / S, h - 1 / S);
}

/** the note's size for a viewport: fitted under the max width and height, gutters each side */
export const noteSize = (aff: Affirmation, vp: { w: number; h: number }) =>
  paperSize(aff, Math.min(vp.w - 2 * num("--aff-note-gutter"), num("--aff-note-max-w")), vp.h * num("--aff-note-max-h"));

type FolderProps = {
  aff: Affirmation;
  size: { w: number; h: number; pad: number };
  /** how many folds are open, and whether the last one has finished */
  onStep?: (opened: number, done: boolean) => void;
};

// direction 3's own fold time, set before the system; the cookie uses --aff-dur-delight
const FOLD_MS = 620;

/** the folded sheet on its own: tap opens one fold, last fold first */
export function Folder({ aff, size, onStep }: FolderProps) {
  // fold angles, in fold order; 180 is folded shut
  const [ang, setAng] = useState<[number, number, number]>([180, 180, 180]);
  const [opened, setOpened] = useState(0);
  const busy = useRef(false);
  const done = opened === 3 && ang.every((a) => a === 0);

  useEffect(() => {
    onStep?.(opened, done);
  }, [opened, done, onStep]);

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
    tween(180, 0, FOLD_MS, set, () => (busy.current = false));
  };

  const { w, h, pad } = size;
  const [outside, setOutside] = useState("none");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOutside(crumplePaper(w, h));
  }, [w, h]);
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
  const lean = 1 - Math.max(0, progress);

  const sheet = (
    <div style={{ position: "absolute", width: w, height: h, background: "var(--aff-sheet)" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={aff.src} alt="" draggable={false} style={{ position: "absolute", left: pad, top: pad, width: w - pad * 2, height: h - pad * 2, objectFit: "contain" }} />
      <Creases w={w} h={h} />
    </div>
  );

  return (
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
            transform: `translate(${w / 2 - vx}px, ${h / 2 - vy}px) rotateX(calc(var(--aff-note-tilt) * ${lean}))`,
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
              boxShadow: "var(--aff-elevation-note)",
              transform: "translateZ(-1px)",
            }}
          />
          {done ? (
            <div style={{ position: "absolute", inset: 0, outline: "1px solid var(--aff-line)", outlineOffset: -1 }}>{sheet}</div>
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
                    <div style={{ position: "absolute", inset: 0, background: "var(--aff-shade)", opacity: shade }} />
                  </div>
                  <div
                    style={{
                      ...face,
                      transform: "rotateY(180deg)",
                      backgroundColor: "var(--aff-sheet-back)",
                      backgroundImage: outside,
                      backgroundSize: `${w}px ${h}px`,
                      backgroundPosition: `${-(1 - c) * cw}px ${-r * ch}px`,
                      boxShadow: `inset 0 0 0 0.5px ${mix("--aff-shade", 8)}`,
                    }}
                  />
                </div>
              );
            })
          )}
        </div>
      </div>
  );
}

export default function FoldedNote() {
  const aff = useToday();
  const vp = useViewport();
  const [round, setRound] = useState(0);
  const [step, setStep] = useState({ opened: 0, done: false });
  const onStep = useCallback((opened: number, done: boolean) => setStep({ opened, done }), []);
  const size = vp.w ? noteSize(aff, vp) : null;
  return (
    <Shell
      n={3}
      hint={unfoldHint(step.opened)}
      done={step.done}
      onAgain={() => setRound((r) => r + 1)}
    >
      {size && <Folder key={round} aff={aff} size={size} onStep={onStep} />}
    </Shell>
  );
}

export const unfoldHint = (opened: number) => (opened === 0 ? "Tap to unfold" : opened < 3 ? `${3 - opened} more` : "");
