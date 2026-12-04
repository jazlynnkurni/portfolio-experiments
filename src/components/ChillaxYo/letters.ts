/**
 * Letter sculptures for "chillax yo". Each letter is drawn as centre-line
 * strokes in x-height units (baseline 0, x-height 1), with its own stroke
 * weight and quirks. The same strokes drive the visible geometry and the
 * compound capsule colliders, so collisions follow the real silhouette,
 * counters and all.
 */

export type Pt = [number, number];

export type Stroke = {
  pts: Pt[];
  closed?: boolean;
  /** radius multiplier along the stroke, t in 0..1 */
  taper?: (t: number) => number;
};

export type LetterDef = {
  id: string;
  char: string;
  /** base stroke radius */
  r: number;
  strokes: Stroke[];
  /** horizontal advance in the phrase layout */
  advance: number;
  /** a separate, detachable dot (the i) */
  dot?: { at: Pt; r: number };
};

const arc = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, step = 12): Pt[] => {
  const out: Pt[] = [];
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / step));
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return out;
};

const ring = (cx: number, cy: number, rx: number, ry: number, n = 28, wobble = 0): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const w = 1 + wobble * Math.sin(a * 3 + 0.7);
    out.push([cx + Math.cos(a) * rx * w, cy + Math.sin(a) * ry * w]);
  }
  return out;
};

export const LETTERS: LetterDef[] = [
  {
    id: "c",
    char: "c",
    r: 0.21,
    advance: 1.02,
    strokes: [{ pts: arc(0.02, 0.5, 0.41, 0.46, 44, 318), taper: (t) => 1.08 - 0.12 * Math.sin(t * Math.PI) }],
  },
  {
    id: "h",
    char: "h",
    r: 0.15,
    advance: 0.98,
    strokes: [
      { pts: [[-0.32, 0], [-0.33, 0.75], [-0.32, 1.5]] },
      {
        pts: [[-0.33, 0.5], [-0.24, 0.8], [-0.02, 0.98], [0.2, 0.92], [0.32, 0.7], [0.34, 0.38], [0.35, 0]],
      },
    ],
  },
  {
    id: "i",
    char: "i",
    r: 0.155,
    advance: 0.56,
    strokes: [{ pts: [[0, 0], [0.01, 0.5], [0, 0.9]] }],
    dot: { at: [0.0, 1.32], r: 0.17 },
  },
  {
    id: "l1",
    char: "l",
    r: 0.19,
    advance: 0.62,
    strokes: [{ pts: [[0.0, 1.5], [-0.09, 0.8], [-0.03, 0]], taper: (t) => 0.92 + 0.16 * Math.sin(t * Math.PI) }],
  },
  {
    id: "l2",
    char: "l",
    r: 0.175,
    advance: 0.58,
    strokes: [{ pts: [[0.0, 0], [0.04, 0.72], [-0.01, 1.46]], taper: (t) => 1.12 - 0.22 * t }],
  },
  {
    id: "a",
    char: "a",
    r: 0.16,
    advance: 1.0,
    strokes: [
      { pts: ring(-0.06, 0.47, 0.34, 0.41, 26, 0.03), closed: true },
      { pts: [[0.33, 0], [0.33, 0.55], [0.31, 0.94]] },
    ],
  },
  {
    id: "x",
    char: "x",
    r: 0.15,
    advance: 1.0,
    strokes: [
      { pts: [[-0.39, 0], [-0.1, 0.44], [0.12, 0.6], [0.39, 1.0]] },
      { pts: [[-0.38, 1.0], [-0.08, 0.58], [0.1, 0.4], [0.4, 0.0]] },
    ],
  },
  {
    id: "y",
    char: "y",
    r: 0.155,
    advance: 1.0,
    strokes: [
      { pts: [[-0.54, 1.0], [-0.3, 0.46], [0.02, -0.06]] },
      { pts: [[0.23, 1.0], [0.08, 0.3], [-0.01, -0.3], [-0.05, -0.51], [-0.3, -0.55], [-0.6, -0.52]] },
    ],
  },
  {
    id: "o",
    char: "o",
    r: 0.22,
    advance: 1.08,
    strokes: [{ pts: ring(0, 0.5, 0.41, 0.43, 28, 0.015), closed: true }],
  },
];

/** index after which the word gap sits ("chillax" | "yo") */
export const WORD_BREAK = 6;
export const WORD_GAP = 0.5;
export const LETTER_GAP = 0.2;
