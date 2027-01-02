import { crosses } from "../script";
import { curve, type Figure, type PlyOptions, type Pt, type Stitcher } from "../stitches";

// Three hares sharing three ears, with a line of cross-stitch script below.
// One hare, one ear and one sprig are traced, then turned by a third, as in the
// reference. The middle of the wheel is 0,0 and y runs down.

const WHITE = ["#ffffff", "#fbf8f0", "#f5f1e6"];
const EYE = ["#1f3016", "#2a3f1d", "#16240f"];

const THIRD = (Math.PI * 2) / 3;
const RING = 426;
const CROSS = 14; // two threads of the linen, so every cross lands in its holes

// traced on a five times enlargement of the lowest hare
const at = ([x, y]: Pt): Pt => [x * 0.4 - 158, y * 0.4 + 10];
const turned = (k: number) => ([x, y]: Pt): Pt => {
  const c = Math.cos(k * THIRD);
  const s = Math.sin(k * THIRD);
  return [x * c - y * s, x * s + y * c];
};
const smooth = (pts: Pt[], n: number): Pt[] => Array.from({ length: n + 1 }, (_, i) => curve(pts, i / n));
const closed = (pts: Pt[], n: number): Pt[] => smooth([...pts, pts[0]], n);

const BODY: Pt[] = [
  [200, 290], [242, 312], [300, 348], [370, 363], [450, 361], [540, 345], [615, 313], [680, 255], [735, 198], [800, 162],
  [880, 150], [960, 156], [1015, 146], [1054, 121], [1040, 165], [985, 197], [1030, 228], [1085, 256], [1135, 252], [1196, 232],
  [1216, 262], [1232, 320], [1268, 385], [1262, 432], [1246, 460], [1229, 425], [1214, 360], [1190, 308], [1150, 300], [1080, 335],
  [1020, 368], [950, 383], [880, 373], [815, 396], [750, 446], [690, 500], [620, 538], [532, 553], [518, 590], [440, 635],
  [375, 668], [290, 726], [242, 768], [215, 812], [152, 828], [160, 795], [205, 757], [272, 708], [345, 648], [380, 605],
  [335, 586], [275, 558], [230, 510], [198, 480], [150, 499], [95, 490], [62, 463], [84, 420], [92, 370], [135, 325],
];
const FORELEG: Pt[] = [[322, 582], [240, 636], [175, 690], [142, 742], [80, 768], [80, 738], [132, 670], [205, 612], [290, 568]];
const HINDLEG: Pt[] = [[1160, 300], [1157, 370], [1156, 440], [1168, 508], [1134, 565], [1114, 540], [1127, 440], [1122, 370], [1114, 312]];

type Blade = [Pt[], Pt[]]; // two edges, both from base to tip
const EAR: Blade = [
  [[222, 296], [290, 192], [370, 112], [460, 76], [560, 65], [650, 60], [730, 38], [812, 2]],
  [[232, 302], [300, 252], [370, 224], [470, 213], [560, 211], [640, 182], [710, 112], [812, 2]],
];
const LEAVES: Blade[] = [
  [[[748, 705], [738, 650], [724, 600], [742, 558], [800, 513], [868, 465]], [[754, 708], [782, 678], [830, 640], [856, 590], [866, 530], [868, 465]]],
  [[[872, 760], [868, 692], [880, 635], [930, 590], [985, 540], [1036, 465]], [[878, 764], [925, 722], [990, 680], [1030, 620], [1043, 550], [1036, 465]]],
  [[[660, 850], [600, 825], [530, 803], [440, 816], [368, 860], [290, 918]], [[660, 856], [610, 886], [560, 920], [495, 941], [400, 938], [290, 918]]],
];
const STEMS: Pt[][] = [
  [[846, 928], [815, 895], [740, 835], [680, 772], [610, 730], [530, 718], [440, 745], [340, 805], [230, 868], [120, 900], [35, 886], [-30, 845], [-66, 790], [-80, 725]],
  [[738, 836], [747, 780], [750, 704]],
  [[814, 896], [838, 836], [875, 760]],
  [[742, 838], [700, 850], [660, 853]],
];

type Flower = { at: Pt; petals: Pt[] };
const petals = (...tips: Pt[]) => tips.map(([x, y]) => [x * 0.445, y * 0.445] as Pt);
const SPRIG: Flower = { at: [-192, 277], petals: petals([42, -140], [-108, -70], [152, -35], [-133, 50], [92, 105]) };
const CORNERS: Flower[] = [
  { at: [-366, -343], petals: petals([33, -140], [-92, -100], [128, -40], [-142, 60], [-32, 115]) },
  { at: [344, -356], petals: petals([-48, -135], [107, -95], [-138, -35], [132, 60], [32, 140]) },
  { at: [-358, 330], petals: petals([-35, -120], [-145, -60], [120, 55], [-115, 105], [25, 135]) },
  { at: [348, 312], petals: petals([50, -117], [150, -42], [-130, 48], [-40, 148], [120, 108]) },
];

const FLOSS = { colors: WHITE, gloss: 0.75, shed: false, wobble: 0.25 };
const LINE: PlyOptions = { ...FLOSS, width: 6.4, strands: 4, strand: 2.1, z: 5.4, lift: 2.2, twist: 0.45, ends: 0.55, segments: 7 };

function blade(s: Stitcher, [left, right]: Blade, place: (p: Pt) => Pt, plies: number, from: number, to: number) {
  const a = smooth(left, 24).map(place);
  const b = smooth(right, 24).map(place);
  const vein = a.map((p, i) => [(p[0] + b[i][0]) / 2, (p[1] + b[i][1]) / 2] as Pt);
  // each half is laid slanting up from the vein to the edge; sewn from the tip
  // down, one side then the other
  s.during(from, to, () => {
    for (const edge of [a, b]) {
      s.satin({
        ...FLOSS, from: vein.slice(0, 21), to: edge.slice(3), plies, strands: 7, strand: 2.3, z: 4, lift: 4.4,
        twist: 0.2, ends: 0.5, jitter: 0.6, overlap: 1.6, segments: 8,
      });
    }
  }, (i) => (plies - 1 - (i % plies)) * 2 + Math.floor(i / plies));
}

function knot(s: Stitcher, [x, y]: Pt, r: number, colors: string[], z = 5) {
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI + s.spread(0.2);
    const dx = Math.cos(a) * r;
    const dy = Math.sin(a) * r;
    s.ply([[x - dx, y - dy], [x - dy * 0.25, y + dx * 0.25], [x + dx, y + dy]], {
      colors, gloss: 0.5, width: r * 0.95, strands: 4, strand: 1.9, z: z + i * 0.8, lift: 3, twist: 0.5, ends: 0.4, segments: 8, shed: false,
    });
  }
}

function flower(s: Stitcher, { at: [x, y], petals: tips }: Flower, place: (p: Pt) => Pt, from: number, to: number) {
  const petal = (to - from) * 0.8 / tips.length;
  tips.forEach(([dx, dy], i) => s.during(from + i * petal, from + (i + 1) * petal, () => {
    const l = Math.hypot(dx, dy);
    const [nx, ny] = [-dy / l, dx / l];
    // five stitches out of one hole, fanned into a drop
    for (const f of [-1, 1, -0.5, 0.5, 0]) {
      const reach = 1 - 0.16 * f * f;
      const pts: Pt[] = [
        [x + dx * 0.34, y + dy * 0.34],
        [x + dx * 0.72 + nx * f * 9, y + dy * 0.72 + ny * f * 9],
        [x + dx * reach + nx * f * 6.5, y + dy * reach + ny * f * 6.5],
      ];
      s.ply(pts.map(place), { ...FLOSS, width: 6.6, strands: 4, strand: 2, z: 4 + (1 - Math.abs(f)) * 1.6, lift: 3.4, twist: 0.2, ends: 0.5, segments: 9 });
    }
  }));
  s.during(to - (to - from) * 0.2, to, () => knot(s, place([x, y]), 10, WHITE));
}

// each letter is sewn out and back: all its under arms first, then the arms that
// cross them on the way home
function script(s: Stitcher, text: string, line: number, from: number, to: number) {
  const r = CROSS / 2 - 0.4;
  const letters = crosses(text);
  const count = letters.flat().length;
  const o = { ...FLOSS, width: 5.6, strands: 4, strand: 1.9, twist: 0.35, ends: 0.3, segments: 7, lift: 3 };
  let t = from;
  for (const letter of letters) {
    const cells = [...letter].sort((a, b) => a[0] - b[0] || b[1] - a[1]).map(([i, j]) => [i * CROSS, line + j * CROSS] as Pt);
    const half = ((to - from) * cells.length) / count / 2;
    s.during(t, t + half, () => {
      for (const [x, y] of cells) s.ply([[x - r, y + r], [x, y], [x + r, y - r]], { ...o, z: 3.2 });
    });
    s.over = true;
    s.during(t + half, t + half * 2, () => {
      for (const [x, y] of [...cells].reverse()) s.ply([[x - r, y - r], [x, y], [x + r, y + r]], { ...o, z: 4.4 });
    });
    s.over = false;
    t += half * 2;
  }
}

const hares = [0, 1, 2].map(turned);

export const threeHares: Figure = {
  center: [0, 232],
  height: 1460,
  minWidth: 960,
  linen: {
    pitch: [CROSS / 2, CROSS / 2],
    weave: [1, 0, 0, 1],
    tint: [0.235, 0.47, 0.115],
    hole: 0.9,
    taper: 0.8,
    thread: [1.0, 1.0, 0.06, 0.8],
    valley: [-700, 200, 0.15],
    pool: 0.08,
    relief: 0.4,
    seed: 6,
    loose: 0.16,
    ground: "#587b3f",
  },
  patches: hares.flatMap((place, k) =>
    [HINDLEG, FORELEG, BODY].map((shape, i) => ({
      kind: "bleached" as const,
      outline: closed(shape, i === 2 ? 63 : 27).slice(0, -1).map((p) => place(at(p))),
      pitch: [4.6, 4.6] as Pt,
      tilt: k * -120 - 8,
      z: 3 + i * 0.4,
      seed: 11 + k * 3 + i,
      woven: [0, 1.3, 0.8, 4.4] as [number, number, number, number],
    })),
  ),

  // The order a hand would take: cloth first, then lines, then fillings, then
  // knots, and the words last. Times are in seconds.
  sewing: 15,
  stitch(s) {
    // the wheel
    s.during(0.3, 5, () => {
      s.stem(Array.from({ length: 180 }, (_, i) => [Math.sin((i / 90) * Math.PI) * RING, -Math.cos((i / 90) * Math.PI) * RING]), 30, {
        ...LINE, closed: true, width: 9.5, strands: 5, strand: 2.4, z: 3, lift: 3.4,
      });
    });

    for (const place of hares) {
      const put = (p: Pt) => place(at(p));
      const stem = (i: number, from: number, to: number) =>
        s.during(from, to, () => s.stem(smooth(STEMS[i], 60).map(put), 24, { ...LINE, z: 3 }));
      stem(0, 4.8, 6.6);
      stem(2, 5.0, 5.5);
      stem(1, 5.3, 5.8);
      stem(3, 5.5, 6.0);
      blade(s, LEAVES[1], put, 14, 5.6, 6.9);
      blade(s, LEAVES[0], put, 14, 5.9, 7.2);
      blade(s, LEAVES[2], put, 14, 6.2, 7.6);
      flower(s, SPRIG, place, 6.7, 8.2);

      s.over = true;
      for (const leg of [HINDLEG, FORELEG]) {
        s.during(4.0, 5.2, () => s.stem(closed(leg, 80).map(put), 18, { ...LINE, closed: true, width: 5.2, z: 4.8 }));
      }
      s.during(4.2, 7.0, () => s.stem(closed(BODY, 240).map(put), 20, { ...LINE, closed: true }));
      s.over = false;
      blade(s, EAR, put, 28, 6.8, 8.7);
      s.over = true;
      s.during(8.6, 9.1, () => {
        knot(s, put([151, 378]), 7.6, EYE, 8);
        s.ply([put([92, 466]), put([98, 472]), put([102, 482])], { width: 2.4, strands: 2, strand: 1.4, colors: EYE, gloss: 0.3, z: 10, lift: 1.4, segments: 6, shed: false });
      });
      s.over = false;
    }
    CORNERS.forEach((f, i) => flower(s, f, (p) => p, 7 + i * 0.3, 8.3 + i * 0.3));

    script(s, "happy", 636, 8.8, 11.4);
    script(s, "new years", 818, 11.4, 14.9);
  },
};
