/* The cover as data. Coordinates are in cover units (862 x 1040), taken from
   the Vitamin P cover: pill centres, sampled colours, and the index of names
   down the right edge drawn as greeked lines. Deterministic, so SSR matches. */

import { MODES, ROWS, type Mode } from "./ascii";

export const W = 862;
export const H = 1040;
export const PILL_H = 30;
export const PLATE = "#000000"; // black, under a white character stream
export const INK = "#2A2520";
export const NEON = "#39FF14"; // the index of names

export type Pill = {
  id: number;
  x: number; // centre
  y: number;
  w: number;
  base: string;
  inks: string[]; // one per ASCII row, the colours that read on the base
  mode: Mode;
};

export type Line = {
  id: number;
  y: number;
  right: number;
  segs: { x: number; w: number }[]; // greeked words
  width: number;
};

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// [screenshot x, screenshot y, colours sampled from that pill]
const RAW: [number, number, string[]][] = [
  [117, 732, ["#1b1213", "#681a1e", "#16171b", "#511b1b"]],
  [340, 754, ["#bd7e7c", "#a88694", "#bc3935", "#ca8475"]],
  [643, 769, ["#171a3b", "#2b2b56", "#11172b", "#2c2e4b"]],
  [566, 826, ["#43170d", "#a27c30", "#552a29", "#271814"]],
  [169, 887, ["#716371", "#deb5b3", "#413343", "#7b191c"]],
  [361, 911, ["#3f4462", "#a3857b", "#661f22", "#623d67"]],
  [431, 943, ["#1c1b15", "#484441", "#d8cfbb", "#22211d"]],
  [253, 946, ["#3f373c", "#71704e", "#1a170f", "#7a7667"]],
  [677, 933, ["#cf9685", "#5e190c", "#c99186", "#d6806b"]],
  [114, 983, ["#553f37", "#7d685d", "#382317", "#725d52"]],
  [228, 999, ["#99796b", "#2a1d17", "#937463", "#978172"]],
  [540, 985, ["#2a2a44", "#d5cac9", "#90515d", "#8d8d8b"]],
  [480, 1017, ["#c9baa8", "#4d4020", "#b57d69", "#d0a789"]],
  [379, 1071, ["#241d21", "#42403e", "#201814", "#5a4a3e"]],
  [182, 1080, ["#4c1815", "#785c46", "#582c20", "#67422c"]],
  [274, 1104, ["#745e3e", "#302512", "#8f785d", "#5a3a1e"]],
  [345, 1137, ["#e6ced6", "#762328", "#2c3a6e", "#d0cfc6"]],
  [631, 1110, ["#c3b6af", "#7d3227", "#e7ad8c", "#966c55"]],
  [690, 1138, ["#888faf", "#0f1719", "#7278a8", "#4e5261"]],
  [88, 1146, ["#912328", "#591119", "#943425", "#683a1e"]],
  [141, 1190, ["#8b868a", "#606034", "#5d5a44", "#736e7d"]],
  [497, 1177, ["#998f93", "#935f36", "#c78b3a", "#8b7c81"]],
  [655, 1207, ["#7e7355", "#32230f", "#887b5d", "#382411"]],
  [212, 1243, ["#832c2e", "#e2dce0", "#4b1f22", "#ccadb1"]],
  [293, 1263, ["#4d4867", "#221d38", "#706a83", "#252435"]],
  [104, 1265, ["#462122", "#743c31", "#302728", "#806160"]],
  [452, 1286, ["#dcd2bf", "#3a1200", "#975247", "#c76a2a"]],
  [735, 1365, ["#20100f", "#b2601e", "#a16849", "#e2c24a"]],
  [118, 1417, ["#d29059", "#80341c", "#daa66c", "#682203"]],
  [482, 1424, ["#6b3638", "#2c3a6e", "#8f777d", "#61222b"]],
  [420, 1471, ["#c9c5cf", "#1a1818", "#9e9aa4", "#6a6267"]],
  [56, 1300, ["#2a3a7a", "#d8cfbb", "#8a2a22", "#2a2520"]],
  [60, 1378, ["#c23a2a", "#e0884a", "#7a1f1a", "#d8cfbb"]],
  [55, 1028, ["#4a6ab0", "#d8cfbb", "#2a3a7a", "#9ab0d8"]],
];

function lum(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

// the pill's own colours that stand off its base, lightest contrast first;
// cream or ink steps in when none of them read
function inksFor(cols: string[]) {
  const b = lum(cols[0]);
  const ratio = (h: string) => {
    const l = lum(h);
    return (Math.max(l, b) + 0.05) / (Math.min(l, b) + 0.05);
  };
  const good = cols.slice(1).filter((c) => ratio(c) >= 2.2).sort((a, c) => ratio(c) - ratio(a));
  if (good.length === 0) good.push(b < 0.25 ? "#EDE6D6" : INK);
  return Array.from({ length: ROWS }, (_, k) => good[k % good.length]);
}

export const PILLS: Pill[] = RAW.map(([sx, sy, cols], i) => {
  const r = rng(i * 104729 + 3);
  const w = 64 + Math.round(r() * 10);
  return { id: i, x: sx - 28, y: sy - 537, w, base: cols[0], inks: inksFor(cols), mode: MODES[i % MODES.length] };
});

// The index of names: ~104 lines, flush right, ragged left, wider in the
// middle of the column than at its head, like the cover.
const LINE_TOP = 22;
const LINE_STEP = 9.6;
const LINE_RIGHT = 858;

export const LINES: Line[] = (() => {
  const r = rng(2024);
  const out: Line[] = [];
  for (let i = 0; i < 104; i++) {
    const y = LINE_TOP + i * LINE_STEP;
    const t = i / 103;
    const reach = 46 + Math.sin(t * Math.PI) * 52; // column bulges mid-way
    const width = Math.round(reach * (0.62 + r() * 0.38));
    const words = 2 + Math.floor(r() * 2);
    const segs: { x: number; w: number }[] = [];
    let x = LINE_RIGHT - width;
    let left = width;
    for (let k = 0; k < words; k++) {
      const last = k === words - 1;
      const sw = last ? left : Math.max(8, Math.round(left * (0.3 + r() * 0.3)));
      segs.push({ x, w: sw });
      x += sw + 4;
      left -= sw + 4;
      if (left < 8) break;
    }
    out.push({ id: i, y, right: LINE_RIGHT, segs, width });
  }
  return out;
})();

// the dotted rule that runs out of the index across the plate
export const RULE = { y: 797 - 537, x1: 622, x2: 800 };

export const DIRECTIONS = [
  { n: 1, name: "Drift", idea: "Each pill floats on its own slow orbit, as if suspended. The index stays still." },
  { n: 2, name: "Roll call", idea: "A reader moves down the index. When it reaches a name, a hairline runs out to the matching pill and the pill lifts." },
  { n: 3, name: "Blister", idea: "The pills slide out of the scatter into a blister grid, rest, then spill back to where they were." },
  { n: 4, name: "Fizz", idea: "The pills rise at their own speeds like a tablet in water, while the index rolls up like credits." },
  { n: 5, name: "Nudge", idea: "Move over the plate and the pills spring away from you, the nearby names lean aside. Still the moment you stop." },
] as const;
