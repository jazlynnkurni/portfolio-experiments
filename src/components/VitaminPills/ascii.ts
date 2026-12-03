/* The living inside of a pill: a small grid of characters that ticks.
   Five behaviours, one per pill in turn. Seeded for the first frame so the
   server and client draw the same thing, Math.random once it runs. */

export type Mode = "digits" | "dots" | "ramp" | "ticker" | "rain";
export const MODES: Mode[] = ["digits", "dots", "ramp", "ticker", "rain"];

export const ROWS = 4;
export const FONT = 7.6; // cover units
export const STEP = 7.5; // row height, cover units
export const CHAR_W = 4.6;

const RAMP = " .:-=+*#%@";
const DOTS = "    ..:'·";
const DIGITS = "0123456789";

type Rand = () => number;
const pickFrom = (s: string, r: Rand) => s[Math.floor(r() * s.length)];

function cell(mode: Mode, r: Rand) {
  if (mode === "digits") return r() < 0.2 ? " " : pickFrom(DIGITS, r);
  if (mode === "dots") return pickFrom(DOTS, r);
  if (mode === "ticker") return r() < 0.25 ? (r() < 0.5 ? " " : ".") : pickFrom(DIGITS, r);
  if (mode === "rain") return r() < 0.65 ? " " : pickFrom("01:.", r);
  return " ";
}

export function makeGrid(mode: Mode, cols: number, r: Rand, phase: number) {
  const g: string[][] = [];
  for (let y = 0; y < ROWS; y++) {
    const row: string[] = [];
    for (let x = 0; x < cols; x++) row.push(mode === "ramp" ? rampAt(x, y, 0, phase) : cell(mode, r));
    g.push(row);
  }
  return g;
}

function rampAt(x: number, y: number, tick: number, phase: number) {
  const v = Math.sin(x * 0.55 - tick * 0.45 + y * 0.9 + phase) * 0.5 + 0.5;
  return RAMP[Math.min(RAMP.length - 1, Math.floor(v * RAMP.length))];
}

/** advance one tick in place */
export function stepGrid(g: string[][], mode: Mode, tick: number, phase: number, r: Rand) {
  const cols = g[0].length;
  if (mode === "digits") {
    for (const row of g) for (let x = 0; x < cols; x++) if (r() < 0.18) row[x] = cell(mode, r);
  } else if (mode === "dots") {
    for (const row of g) for (let x = 0; x < cols; x++) if (r() < 0.12) row[x] = cell(mode, r);
  } else if (mode === "ramp") {
    for (let y = 0; y < g.length; y++) for (let x = 0; x < cols; x++) g[y][x] = rampAt(x, y, tick, phase);
  } else if (mode === "ticker") {
    // rows run in alternate directions, one character a tick
    g.forEach((row, y) => {
      if (y % 2 === 0) {
        row.shift();
        row.push(cell(mode, r));
      } else {
        row.pop();
        row.unshift(cell(mode, r));
      }
    });
  } else {
    // rain: everything falls a row, a fresh row arrives at the top
    g.pop();
    g.unshift(Array.from({ length: cols }, () => cell(mode, r)));
  }
}

/* The ground: a field of white characters behind everything. Rows stream
   sideways in alternate directions and single characters flip as they go. */
export const BG_FONT = 12;
export const BG_STEP = 13;
export const BG_CHAR_W = 7.3;
const BG_SET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function bgCell(r: Rand) {
  const v = r();
  if (v < 0.3) return " ";
  return pickFrom(BG_SET, r);
}

export function makeStream(rows: number, cols: number, r: Rand) {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => bgCell(r)));
}

export function stepStream(g: string[][], tick: number, r: Rand) {
  g.forEach((row, y) => {
    // every third row holds still and only flips, so the field never reads as one sheet sliding
    const lane = y % 3;
    if (lane === 0) {
      // runs left, a character a tick
      row.shift();
      row.push(bgCell(r));
    } else if (lane === 2 && tick % 2 === 0) {
      // runs right at half speed
      row.pop();
      row.unshift(bgCell(r));
    }
    for (let x = 0; x < row.length; x++) if (r() < 0.04) row[x] = bgCell(r);
  });
}
