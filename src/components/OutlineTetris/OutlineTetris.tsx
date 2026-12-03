"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./OutlineTetris.module.css";

/*
  OUTLINE TETRIS
  --------------
  Tetris drawn in the style of the "One extends one's limits" poster: warm
  paper, no fills, every piece is one continuous outline of its merged cells
  with half-cell rounding on every corner, convex and concave. Each outline
  is a saturated ink line with a soft blurred glow that bleeds mostly
  inward, printed in multiply so crossings and shared edges darken like
  overprinted ink.

  Standard line clears: a full row goes and everything above drops a row.
  A piece cut by a clear keeps the rounded corners it landed with and
  closes flat along the cut, so it never reshapes into a pill or a circle.

  Keys: arrows move, up or X rotates, Z rotates back, down soft drops,
  space hard drops, P pauses, R restarts. Touch: drag to move, drag down to
  soft drop, tap to rotate, flick down to hard drop.
*/

type Variant = "full" | "embed";
type Status = "ready" | "playing" | "paused" | "over";
type Kind = "I" | "O" | "T" | "S" | "Z" | "J" | "L";
type Ink = { core: string; glow: string };
type Piece = {
  kind: Kind;
  m: number[][];
  x: number;
  y: number;
  id: number;
  ink: number;
};
// A landed piece keeps the cells it landed with. rowNow maps each of its
// original rows to where that row sits now, or null once it is cleared.
type Meta = { ink: number; cells: Cell[]; rowNow: Map<number, number | null> };
type Cell = [number, number]; // [row, col]
type Pt = [number, number]; // [x, y] in grid units

type OutlineTetrisProps = {
  variant?: Variant;
  className?: string;
};

const COLS = 10;
const ROWS = 20;

// Sampled off the poster: a saturated core and a lighter glow per ink.
const INKS: Ink[] = [
  { core: "#ee3a22", glow: "#ff8a5a" }, // red
  { core: "#2c7de6", glow: "#6ab8ff" }, // blue
  { core: "#1f7230", glow: "#6cb35c" }, // green
  { core: "#f0b11e", glow: "#ffd660" }, // yellow
  { core: "#ef9ec3", glow: "#f8c6dc" }, // pink
];

const SHAPES: Record<Kind, number[][]> = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  O: [
    [1, 1],
    [1, 1],
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
};
const KINDS = Object.keys(SHAPES) as Kind[];

// Gravity in ms per row, by level.
const SPEEDS = [800, 717, 633, 550, 467, 383, 300, 217, 133, 100, 83, 83, 83, 67, 67, 67, 50, 50, 50, 33];
const DAS = 150;
const ARR = 45;
const SOFT = 40;
const LOCK = 500;
const LOCK_RESETS = 15;
const LINE_SCORE = [0, 100, 300, 500, 800];

/* ---------- geometry ---------- */

const rotate = (m: number[][], dir: 1 | -1) => {
  const n = m.length;
  return m.map((_, r) =>
    m.map((__, c) => (dir === 1 ? m[n - 1 - c][r] : m[c][n - 1 - r])),
  );
};

const k = (r: number, c: number) => `${r},${c}`;

// 4-connected groups, so a piece cut in two by a clear traces as two shapes.
function components(cells: Cell[]): Cell[][] {
  const left = new Map(cells.map((cell) => [k(cell[0], cell[1]), cell]));
  const out: Cell[][] = [];
  while (left.size) {
    const first = left.values().next().value as Cell;
    left.delete(k(first[0], first[1]));
    const comp: Cell[] = [first];
    for (let i = 0; i < comp.length; i++) {
      const [r, c] = comp[i];
      for (const [dr, dc] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const key = k(r + dr, c + dc);
        const nb = left.get(key);
        if (nb) {
          left.delete(key);
          comp.push(nb);
        }
      }
    }
    out.push(comp);
  }
  return out;
}

// Boundary of a hole-free group of cells, clockwise on screen, corners only.
function contour(comp: Cell[]): Pt[] {
  const has = new Set(comp.map(([r, c]) => k(r, c)));
  const next = new Map<string, Pt>();
  for (const [r, c] of comp) {
    if (!has.has(k(r - 1, c))) next.set(`${c},${r}`, [c + 1, r]);
    if (!has.has(k(r, c + 1))) next.set(`${c + 1},${r}`, [c + 1, r + 1]);
    if (!has.has(k(r + 1, c))) next.set(`${c + 1},${r + 1}`, [c, r + 1]);
    if (!has.has(k(r, c - 1))) next.set(`${c},${r + 1}`, [c, r]);
  }
  const start = (next.keys().next().value as string).split(",").map(Number) as Pt;
  const pts: Pt[] = [];
  let p: Pt = start;
  let guard = 0;
  do {
    pts.push(p);
    p = next.get(`${p[0]},${p[1]}`)!;
  } while ((p[0] !== start[0] || p[1] !== start[1]) && guard++ < 400);
  const n = pts.length;
  return pts.filter((q, i) => {
    const a = pts[(i - 1 + n) % n];
    const b = pts[(i + 1) % n];
    return !((a[0] === q[0] && q[0] === b[0]) || (a[1] === q[1] && q[1] === b[1]));
  });
}

// Every corner, convex or concave, rounds by half a cell, unless `round`
// says that corner stays square.
function roundedPath(
  pts: Pt[],
  cell: number,
  ox: number,
  oy: number,
  round: (p: Pt) => boolean = () => true,
): Path2D {
  const path = new Path2D();
  const n = pts.length;
  const X = (p: Pt) => ox + p[0] * cell;
  const Y = (p: Pt) => oy + p[1] * cell;
  const mid = (a: Pt, b: Pt): Pt => [(X(a) + X(b)) / 2, (Y(a) + Y(b)) / 2];
  const r = cell * 0.5;
  const m0 = mid(pts[n - 1], pts[0]);
  path.moveTo(m0[0], m0[1]);
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const m = mid(p, pts[(i + 1) % n]);
    path.arcTo(X(p), Y(p), m[0], m[1], round(p) ? r : 0);
  }
  path.closePath();
  return path;
}

/* ---------- ink ---------- */

const OFF = 6000;

// Draws only the blurred shadow of a stroke: the stroke itself is pushed
// far off canvas and its shadow is offset back into place.
function blurStroke(
  ctx: CanvasRenderingContext2D,
  path: Path2D,
  width: number,
  color: string,
  blur: number,
  dpr: number,
) {
  ctx.save();
  ctx.translate(-OFF, 0);
  ctx.shadowOffsetX = OFF * dpr;
  ctx.shadowOffsetY = 0;
  ctx.shadowBlur = blur * dpr;
  ctx.shadowColor = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = "round";
  ctx.stroke(path);
  ctx.restore();
}

function drawInk(
  ctx: CanvasRenderingContext2D,
  path: Path2D,
  ink: Ink,
  cell: number,
  dpr: number,
) {
  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  // Inner glow: a wide soft band, clipped to the inside of the shape.
  ctx.save();
  ctx.clip(path);
  blurStroke(ctx, path, cell * 0.22, ink.glow, cell * 0.18, dpr);
  ctx.restore();
  // A thinner halo on both sides of the line.
  ctx.globalAlpha = 0.55;
  blurStroke(ctx, path, cell * 0.08, ink.glow, cell * 0.08, dpr);
  ctx.globalAlpha = 1;
  // The ink line itself, slightly soft.
  blurStroke(ctx, path, cell * 0.06, ink.core, cell * 0.025, dpr);
  ctx.restore();
}

/* ---------- component ---------- */

export default function OutlineTetris({ variant = "full", className }: OutlineTetrisProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const staticRef = useRef<HTMLCanvasElement>(null);
  const activeRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLCanvasElement>(null);
  const grainRef = useRef<HTMLDivElement>(null);
  const [hud, setHud] = useState({ score: 0, lines: 0, level: 1 });
  const [status, setStatusState] = useState<Status>("ready");
  const [touch, setTouch] = useState(false);

  useEffect(() => {
    const stage = stageRef.current!;
    const boardEl = boardRef.current!;
    const previewEl = previewRef.current!;
    const sc = staticRef.current!;
    const ac = activeRef.current!;
    const nc = nextRef.current!;
    const sctx = sc.getContext("2d")!;
    const actx = ac.getContext("2d")!;
    const nctx = nc.getContext("2d")!;

    setTouch(window.matchMedia("(hover: none)").matches);

    // Paper grain, generated once.
    {
      const g = document.createElement("canvas");
      g.width = g.height = 160;
      const gx = g.getContext("2d")!;
      const img = gx.createImageData(160, 160);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = 226 + Math.random() * 29;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      gx.putImageData(img, 0, 0);
      grainRef.current!.style.backgroundImage = `url(${g.toDataURL()})`;
    }

    /* state */
    let cell = 32;
    let bleed = 16;
    let pc = 20;
    let pBleed = 10;
    let dpr = 1;

    const board = new Int32Array(ROWS * COLS);
    const metas = new Map<number, Meta>();
    let idSeq = 1;
    let lastInk = -1;
    let bag: Kind[] = [];
    let cur: Piece | null = null;
    let next: Piece | null = null;
    let status: Status = "ready";
    let score = 0;
    let lines = 0;
    let level = 1;
    let fallAcc = 0;
    let lockStart: number | null = null;
    let lockResets = 0;
    let dirtyStatic = true;
    let dirtyActive = true;
    let dirtyNext = true;
    let dirtyHud = false;
    const held = { left: false, right: false, down: false };
    let dasDir = 0;
    let dasTime = 0;
    let arrAcc = 0;
    let softAcc = 0;

    const setStatus = (s: Status) => {
      status = s;
      setStatusState(s);
    };

    /* pieces */
    const takeKind = (): Kind => {
      if (!bag.length) {
        bag = [...KINDS];
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [bag[i], bag[j]] = [bag[j], bag[i]];
        }
      }
      return bag.pop()!;
    };

    const makePiece = (): Piece => {
      const kind = takeKind();
      let ink = 0;
      do ink = Math.floor(Math.random() * INKS.length);
      while (ink === lastInk);
      lastInk = ink;
      const m = SHAPES[kind].map((row) => [...row]);
      return {
        kind,
        m,
        x: Math.floor((COLS - m.length) / 2),
        y: kind === "I" ? -1 : 0,
        id: idSeq++,
        ink,
      };
    };

    const cellsOf = (m: number[][], x: number, y: number): Cell[] => {
      const out: Cell[] = [];
      m.forEach((row, i) => row.forEach((v, j) => v && out.push([y + i, x + j])));
      return out;
    };

    const collides = (m: number[][], x: number, y: number) =>
      cellsOf(m, x, y).some(
        ([r, c]) => c < 0 || c >= COLS || r >= ROWS || (r >= 0 && board[r * COLS + c] !== 0),
      );

    const tryMove = (dx: number, dy: number) => {
      if (!cur || collides(cur.m, cur.x + dx, cur.y + dy)) return false;
      cur.x += dx;
      cur.y += dy;
      if (dy > 0) lockResets = 0;
      dirtyActive = true;
      return true;
    };

    const onManip = () => {
      if (lockStart !== null && lockResets < LOCK_RESETS) {
        lockStart = performance.now();
        lockResets++;
      }
    };

    const tryRotate = (dir: 1 | -1) => {
      if (!cur || cur.kind === "O") return;
      const m = rotate(cur.m, dir);
      const kicks =
        cur.kind === "I"
          ? [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1]]
          : [[0, 0], [-1, 0], [1, 0], [0, -1], [-1, -1], [1, -1]];
      for (const [dx, dy] of kicks) {
        if (!collides(m, cur.x + dx, cur.y + dy)) {
          cur.m = m;
          cur.x += dx;
          cur.y += dy;
          dirtyActive = true;
          onManip();
          return;
        }
      }
    };

    const spawn = () => {
      cur = next ?? makePiece();
      next = makePiece();
      fallAcc = 0;
      lockStart = null;
      lockResets = 0;
      dirtyActive = true;
      dirtyNext = true;
      if (collides(cur.m, cur.x, cur.y)) gameOver();
    };

    const gameOver = () => {
      setStatus("over");
      held.left = held.right = held.down = false;
      dasDir = 0;
      dirtyActive = true;
    };

    const clearLines = () => {
      let cleared = 0;
      for (let r = ROWS - 1; r >= 0; r--) {
        let full = true;
        for (let c = 0; c < COLS; c++) if (!board[r * COLS + c]) full = false;
        if (!full) continue;
        board.copyWithin(COLS, 0, r * COLS);
        board.fill(0, 0, COLS);
        for (const meta of metas.values())
          for (const [o, n] of meta.rowNow) {
            if (n === null) continue;
            if (n === r) meta.rowNow.set(o, null);
            else if (n < r) meta.rowNow.set(o, n + 1);
          }
        cleared++;
        r++;
      }
      if (cleared) {
        for (const [id, meta] of [...metas])
          if ([...meta.rowNow.values()].every((n) => n === null)) metas.delete(id);
        score += LINE_SCORE[cleared] * level;
        lines += cleared;
        level = Math.floor(lines / 10) + 1;
        dirtyHud = true;
      }
    };

    const lock = () => {
      if (!cur) return;
      const cells = cellsOf(cur.m, cur.x, cur.y);
      if (cells.some(([r]) => r < 0)) {
        gameOver();
        return;
      }
      for (const [r, c] of cells) board[r * COLS + c] = cur.id;
      metas.set(cur.id, {
        ink: cur.ink,
        cells,
        rowNow: new Map(cells.map(([r]) => [r, r] as [number, number | null])),
      });
      clearLines();
      dirtyStatic = true;
      spawn();
    };

    const hardDrop = () => {
      let d = 0;
      while (tryMove(0, 1)) d++;
      score += d * 2;
      dirtyHud = true;
      lock();
    };

    const softStep = () => {
      if (tryMove(0, 1)) {
        score += 1;
        fallAcc = 0;
        dirtyHud = true;
      }
    };

    const start = () => {
      board.fill(0);
      metas.clear();
      bag = [];
      score = 0;
      lines = 0;
      level = 1;
      next = null;
      dirtyStatic = true;
      dirtyHud = true;
      setStatus("playing");
      spawn();
    };

    const togglePause = () => {
      if (status === "playing") setStatus("paused");
      else if (status === "paused") setStatus("playing");
      held.left = held.right = held.down = false;
      dasDir = 0;
    };

    /* drawing */
    const shapeFor = (cells: Cell[], size: number, ox: number, oy: number) =>
      components(cells).map((comp) => ({ comp, path: roundedPath(contour(comp), size, ox, oy) }));

    const renderStatic = () => {
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.clearRect(0, 0, sc.width, sc.height);
      sctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // The well, as a hairline.
      sctx.strokeStyle = "rgba(20, 23, 27, 0.1)";
      sctx.lineWidth = 1;
      sctx.beginPath();
      sctx.roundRect(bleed + 0.5, bleed + 0.5, COLS * cell - 1, ROWS * cell - 1, cell * 0.5);
      sctx.stroke();

      // Each piece keeps the outline it landed with. After a line clear the
      // rows left are traced again where they sit now, but a corner keeps
      // its rounding only if it was that same corner of the landed shape.
      // Corners made by the cut stay square, so a sliced piece closes flat
      // along the cut instead of reshaping into a pill or a circle.
      for (const meta of metas.values()) {
        const had = new Set(meta.cells.map(([r, c]) => k(r, c)));
        const origOf = new Map<number, number>();
        for (const [o, n] of meta.rowNow) if (n !== null) origOf.set(n, o);
        const now: Cell[] = [];
        for (const [r, c] of meta.cells) {
          const n = meta.rowNow.get(r);
          if (n != null) now.push([n, c]);
        }
        if (!now.length) continue;
        const has = new Set(now.map(([r, c]) => k(r, c)));
        const round = ([x, y]: Pt) => {
          const upNow = has.has(k(y - 1, x - 1)) || has.has(k(y - 1, x));
          const oy = upNow ? origOf.get(y - 1)! + 1 : origOf.get(y)!;
          for (const cx of [x - 1, x]) {
            if (has.has(k(y - 1, cx)) !== had.has(k(oy - 1, cx))) return false;
            if (has.has(k(y, cx)) !== had.has(k(oy, cx))) return false;
          }
          return true;
        };
        for (const comp of components(now)) {
          const path = roundedPath(contour(comp), cell, bleed, bleed, round);
          drawInk(sctx, path, INKS[meta.ink], cell, dpr);
        }
      }
    };

    const renderActive = () => {
      actx.setTransform(1, 0, 0, 1, 0, 0);
      actx.clearRect(0, 0, ac.width, ac.height);
      if (!cur || status === "ready") return;
      actx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Ghost: where it lands, as a faint hairline.
      let gy = cur.y;
      while (!collides(cur.m, cur.x, gy + 1)) gy++;
      if (gy !== cur.y && status === "playing") {
        actx.save();
        actx.globalAlpha = 0.28;
        actx.strokeStyle = INKS[cur.ink].core;
        actx.lineWidth = 1;
        for (const { path } of shapeFor(cellsOf(cur.m, cur.x, gy), cell, bleed, bleed)) actx.stroke(path);
        actx.restore();
      }

      for (const { path } of shapeFor(cellsOf(cur.m, cur.x, cur.y), cell, bleed, bleed)) drawInk(actx, path, INKS[cur.ink], cell, dpr);
    };

    const renderNext = () => {
      nctx.setTransform(1, 0, 0, 1, 0, 0);
      nctx.clearRect(0, 0, nc.width, nc.height);
      if (!next || status === "ready") return;
      nctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cells = cellsOf(next.m, 0, 0);
      const minR = Math.min(...cells.map((c) => c[0]));
      const minC = Math.min(...cells.map((c) => c[1]));
      const maxR = Math.max(...cells.map((c) => c[0]));
      const maxC = Math.max(...cells.map((c) => c[1]));
      const w = maxC - minC + 1;
      const h = maxR - minR + 1;
      const norm = cells.map(([r, c]) => [r - minR, c - minC] as Cell);
      const ox = pBleed + ((4 - w) * pc) / 2;
      const oy = pBleed + ((2 - h) * pc) / 2;
      for (const { path } of shapeFor(norm, pc, ox, oy)) drawInk(nctx, path, INKS[next.ink], pc, dpr);
    };

    /* layout */
    const sizeCanvas = (cv: HTMLCanvasElement, w: number, h: number, b: number) => {
      cv.width = Math.round((w + b * 2) * dpr);
      cv.height = Math.round((h + b * 2) * dpr);
      cv.style.width = `${w + b * 2}px`;
      cv.style.height = `${h + b * 2}px`;
      cv.style.left = `${-b}px`;
      cv.style.top = `${-b}px`;
    };

    const layout = () => {
      const W = stage.clientWidth;
      const H = stage.clientHeight;
      const narrow = W < 640;
      stage.dataset.narrow = String(narrow);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const fit = narrow
        ? Math.min((W - 48) / COLS, (H - 96 - 56 - 24) / ROWS)
        : Math.min((W - 128 - 128 - 48) / COLS, (H - 96) / ROWS);
      cell = Math.max(14, Math.min(44, Math.floor(fit)));
      bleed = Math.ceil(cell * 0.5);
      pc = narrow ? Math.round(cell * 0.5) : Math.round(cell * 0.6);
      pBleed = Math.ceil(pc * 0.5);
      boardEl.style.width = `${COLS * cell}px`;
      boardEl.style.height = `${ROWS * cell}px`;
      previewEl.style.width = `${4 * pc}px`;
      previewEl.style.height = `${2 * pc}px`;
      sizeCanvas(sc, COLS * cell, ROWS * cell, bleed);
      sizeCanvas(ac, COLS * cell, ROWS * cell, bleed);
      sizeCanvas(nc, 4 * pc, 2 * pc, pBleed);
      dirtyStatic = dirtyActive = dirtyNext = true;
    };

    /* loop */
    let last = performance.now();
    let raf = 0;
    let lastStatus: Status = status;
    const frame = (t: number) => {
      const dt = Math.min(100, t - last);
      last = t;

      if (status === "playing" && cur) {
        if (dasDir && t - dasTime >= DAS) {
          arrAcc += dt;
          while (arrAcc >= ARR) {
            arrAcc -= ARR;
            if (tryMove(dasDir, 0)) onManip();
          }
        }
        if (held.down) {
          softAcc += dt;
          while (softAcc >= SOFT) {
            softAcc -= SOFT;
            softStep();
          }
        }
        const speed = SPEEDS[Math.min(level - 1, SPEEDS.length - 1)];
        fallAcc += dt;
        while (fallAcc >= speed) {
          fallAcc -= speed;
          if (!tryMove(0, 1)) {
            fallAcc = 0;
            break;
          }
        }
        if (collides(cur.m, cur.x, cur.y + 1)) {
          if (lockStart === null) lockStart = t;
          else if (t - lockStart >= LOCK) lock();
        } else {
          lockStart = null;
        }
      }

      if (status !== lastStatus) {
        lastStatus = status;
        dirtyActive = dirtyNext = true;
      }
      if (dirtyStatic) {
        dirtyStatic = false;
        renderStatic();
      }
      if (dirtyActive) {
        dirtyActive = false;
        renderActive();
      }
      if (dirtyNext) {
        dirtyNext = false;
        renderNext();
      }
      if (dirtyHud) {
        dirtyHud = false;
        setHud({ score, lines, level });
      }
      raf = requestAnimationFrame(frame);
    };

    /* input */
    const GAME_KEYS = new Set([
      "ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp", " ", "x", "X", "z", "Z",
      "p", "P", "Escape", "r", "R", "Enter",
    ]);

    const onKeyDown = (e: KeyboardEvent) => {
      if (!GAME_KEYS.has(e.key)) return;
      e.preventDefault();
      if (e.repeat) return;
      const key = e.key;
      if (status === "ready" || status === "over") {
        if (key === " " || key === "Enter" || key === "r" || key === "R") start();
        return;
      }
      if (key === "p" || key === "P" || key === "Escape") return togglePause();
      if (key === "r" || key === "R") return start();
      if (status !== "playing") return;
      const now = performance.now();
      switch (key) {
        case "ArrowLeft":
          held.left = true;
          if (tryMove(-1, 0)) onManip();
          dasDir = -1;
          dasTime = now;
          arrAcc = 0;
          break;
        case "ArrowRight":
          held.right = true;
          if (tryMove(1, 0)) onManip();
          dasDir = 1;
          dasTime = now;
          arrAcc = 0;
          break;
        case "ArrowDown":
          held.down = true;
          softAcc = 0;
          softStep();
          break;
        case "ArrowUp":
        case "x":
        case "X":
          tryRotate(1);
          break;
        case "z":
        case "Z":
          tryRotate(-1);
          break;
        case " ":
          hardDrop();
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const now = performance.now();
      if (e.key === "ArrowLeft") {
        held.left = false;
        if (dasDir === -1) {
          dasDir = held.right ? 1 : 0;
          dasTime = now;
          arrAcc = 0;
        }
      } else if (e.key === "ArrowRight") {
        held.right = false;
        if (dasDir === 1) {
          dasDir = held.left ? -1 : 0;
          dasTime = now;
          arrAcc = 0;
        }
      } else if (e.key === "ArrowDown") {
        held.down = false;
      }
    };

    let ptr: { id: number; x0: number; y0: number; t0: number; lx: number; ly: number; moved: boolean } | null = null;

    const onPointerDown = (e: PointerEvent) => {
      if (variant === "embed") stage.focus();
      if (status === "ready" || status === "over") {
        start();
        return;
      }
      if (status === "paused") {
        togglePause();
        return;
      }
      ptr = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), lx: e.clientX, ly: e.clientY, moved: false };
      stage.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!ptr || e.pointerId !== ptr.id || status !== "playing") return;
      while (e.clientX - ptr.lx >= cell) {
        if (tryMove(1, 0)) onManip();
        ptr.lx += cell;
        ptr.moved = true;
      }
      while (e.clientX - ptr.lx <= -cell) {
        if (tryMove(-1, 0)) onManip();
        ptr.lx -= cell;
        ptr.moved = true;
      }
      while (e.clientY - ptr.ly >= cell) {
        softStep();
        ptr.ly += cell;
        ptr.moved = true;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!ptr || e.pointerId !== ptr.id) return;
      const dt = performance.now() - ptr.t0;
      const dx = e.clientX - ptr.x0;
      const dy = e.clientY - ptr.y0;
      if (status === "playing") {
        if (!ptr.moved && dt < 300 && Math.abs(dx) < 10 && Math.abs(dy) < 10) tryRotate(1);
        else if (dy > cell * 2 && dt < 250 && Math.abs(dy) > Math.abs(dx) * 2) hardDrop();
      }
      ptr = null;
    };

    const onBlur = () => {
      held.left = held.right = held.down = false;
      dasDir = 0;
    };
    const onVisibility = () => {
      if (document.hidden && status === "playing") togglePause();
    };

    const keyTarget: Window | HTMLElement = variant === "full" ? window : stage;
    keyTarget.addEventListener("keydown", onKeyDown as EventListener);
    keyTarget.addEventListener("keyup", onKeyUp as EventListener);
    stage.addEventListener("pointerdown", onPointerDown);
    stage.addEventListener("pointermove", onPointerMove);
    stage.addEventListener("pointerup", onPointerUp);
    stage.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibility);

    const ro = new ResizeObserver(layout);
    ro.observe(stage);
    layout();
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      keyTarget.removeEventListener("keydown", onKeyDown as EventListener);
      keyTarget.removeEventListener("keyup", onKeyUp as EventListener);
      stage.removeEventListener("pointerdown", onPointerDown);
      stage.removeEventListener("pointermove", onPointerMove);
      stage.removeEventListener("pointerup", onPointerUp);
      stage.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [variant]);

  const message =
    status === "ready"
      ? [touch ? "Tap to start" : "Press space to start"]
      : status === "paused"
        ? ["Paused", touch ? "Tap to go on" : "P to go on"]
        : status === "over"
          ? ["Game over", touch ? "Tap to play again" : "Space to play again"]
          : null;

  return (
    <div
      ref={stageRef}
      className={`${styles.stage} ${variant === "full" ? styles.full : styles.embed} ${className ?? ""}`}
      tabIndex={variant === "embed" ? 0 : undefined}
    >
      <div className={styles.layout}>
        <div className={styles.rig}>
          <div ref={boardRef} className={styles.board}>
            <canvas ref={staticRef} className={styles.canvas} />
            <canvas ref={activeRef} className={`${styles.canvas} ${styles.active}`} />
            {message && (
              <div className={styles.message}>
                <span>
                  {message.map((line) => (
                    <span key={line} className={styles.text}>
                      {line}
                    </span>
                  ))}
                </span>
              </div>
            )}
          </div>
          <div className={styles.side}>
            <div className={styles.group}>
              <span className={styles.text}>Next</span>
              <div ref={previewRef} className={styles.preview}>
                <canvas ref={nextRef} className={styles.canvas} />
              </div>
            </div>
            <div className={styles.group}>
              <span className={styles.text}>Score</span>
              <span className={styles.text}>{hud.score}</span>
            </div>
            <div className={styles.group}>
              <span className={styles.text}>Lines</span>
              <span className={styles.text}>{hud.lines}</span>
            </div>
            <div className={styles.group}>
              <span className={styles.text}>Level</span>
              <span className={styles.text}>{hud.level}</span>
            </div>
          </div>
        </div>
      </div>
      <div ref={grainRef} className={styles.grain} />
    </div>
  );
}
