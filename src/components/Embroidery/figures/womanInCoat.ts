import type { Figure, Pt } from "../stitches";

// Traced from the reference photo, in its own pixels (826 x 1094, y down).
// Coat and bag are cut scraps of real cloth; everything else is floss.

const HAIR = ["#1b1413", "#211615", "#291b19", "#151011", "#3a2926", "#110e0f"];
const SKIN = ["#cba08a", "#bf917c", "#dcb9a3", "#b08270"];
const SKIN_DARK = ["#8a6352", "#97705f", "#765242", "#a27b69"];
const SKY = ["#4d7090", "#42638a", "#5e84a6", "#34526f", "#84a5c2"];
const TEAL = ["#1b3a45", "#214a52", "#162f3a", "#285a5f", "#192f40"];
const NAVY = ["#121f28", "#172c36", "#0f1820", "#1b343f"];
const BROWN = ["#241713", "#1d1210", "#33211b", "#171010", "#463028"];
const TROUSER = ["#3c3030", "#32282b", "#4d4040", "#292122", "#675554"];
const BOOT = ["#0c0b0e", "#0f0d11", "#09080a", "#141014"];
const RUST = ["#25110f", "#301714", "#1c0d0d", "#140b0c"];
const BLACK = ["#0a0b0f", "#0e0f14", "#07080a"];

const HEM: Pt[] = [[402, 852], [463, 864], [522, 867]];

export const womanInCoat: Figure = {
  center: [482, 645],
  height: 900,
  minWidth: 330,
  hit: [392, 276, 600, 1014],
  joints: [
    { at: [490, 380], soft: 16 }, // 1 head, at the neck
    { at: [512, 414], soft: 70 }, // 2 arm, at the shoulder seam
    { at: [535, 694], soft: 14, parent: 2 }, // 3 bag, hanging from the hand
  ],
  // a small nod and a swing of the arm, the bag always a frame behind
  poses: [
    [-2, 2.5, -2],
    [-5, 6, -4],
    [-6, 7.5, 1],
    [-4, 4, 5],
    [-1.5, -1.5, 3],
    [0, -0.8, -1.5],
  ],
  patches: [
    {
      // coat, upper body
      kind: "tweed", pitch: [6.1, 6.9], tilt: -1.5, z: 8, seed: 3, phase: [0.2, 0.3],
      outline: [[462, 408], [484, 394], [506, 384], [522, 402], [527, 480], [533, 560], [540, 640], [470, 640], [411, 624], [418, 600], [417, 571], [424, 552], [428, 528], [440, 484], [444, 440]],
    },
    {
      // coat, skirt
      kind: "tweed", pitch: [6.1, 6.9], tilt: 3, z: 8.5, seed: 11, phase: [0.6, 1.4],
      outline: [[416, 621], [470, 624], [540, 640], [550, 664], [553, 726], [546, 776], [534, 815], [529, 839], [523, 867], [463, 863], [408, 857], [403, 843], [400, 814], [398, 786], [397, 759], [405, 733], [411, 704], [420, 694], [421, 650]],
    },
    {
      // sleeve
      kind: "tweed", pitch: [6.1, 6.9], tilt: 1, joint: 2, layer: 1, z: 13.5, seed: 23, phase: [0.1, 2.2],
      outline: [[509, 398], [524, 406], [540, 425], [551, 448], [557, 472], [563, 503], [567, 522], [564, 559], [565, 590], [568, 622], [560, 656], [557, 684], [512, 690], [503, 664], [505, 630], [503, 551], [500, 488], [498, 440], [502, 414]],
    },
    {
      // bag
      kind: "blue", pitch: [4.05, 4.4], tilt: 4, joint: 3, layer: 1, z: 17.5, seed: 5,
      outline: [[486, 731], [507, 722], [529, 723], [562, 727], [572, 733], [577, 772], [581, 815], [575, 819], [539, 806], [520, 811], [496, 811], [464, 807], [468, 786]],
    },
  ],

  stitch(s) {
    // trousers: short stitches, long and short, never lined up
    const leg = (from: Pt[], to: Pt[], rows: number, plies: number) => {
      const at = (r: Pt[], t: number): Pt => [r[0][0] + (r[1][0] - r[0][0]) * t, r[0][1] + (r[1][1] - r[0][1]) * t];
      for (let r = 0; r < rows; r++) {
        for (let i = 0; i < plies; i++) {
          const t = (i + 0.5) / plies + s.spread(0.05);
          const a = at(from, t);
          const b = at(to, t);
          const k0 = r / rows - 0.06 + s.spread(0.09);
          const k1 = k0 + 1.35 / rows + s.spread(0.08);
          const p = (k: number, dx: number): Pt => [a[0] + (b[0] - a[0]) * k + dx, a[1] + (b[1] - a[1]) * k];
          s.ply([p(k0, -2 + s.spread(2)), p((k0 + k1) / 2, s.spread(1.2)), p(Math.min(k1, 1.04), 2 + s.spread(2))], {
            width: 8.5, strands: 9, strand: 1.9, z: 3.4 + r * 0.4 + s.rand() * 1.2, lift: 2.6, twist: 0.35,
            colors: TROUSER, gloss: 0.42, ends: 0.55, wobble: 0.6,
          });
        }
      }
    };
    leg([[446, 856], [482, 858]], [[455, 942], [486, 946]], 3, 7);
    leg([[482, 858], [525, 864]], [[489, 954], [528, 960]], 3, 10);

    // boots
    s.satin({ from: [[405, 973], [398, 988], [402, 999]], to: [[447, 960], [448, 984], [452, 1007]], plies: 9, layers: 2, strands: 6, strand: 1.9, z: 3.6, lift: 2.4, colors: [...RUST, ...BOOT], gloss: 0.25, dome: 1.5, bend: 1 });
    s.satin({ from: [[443, 938], [476, 936], [492, 951], [514, 951]], to: [[441, 1004], [468, 1010], [488, 1012], [512, 1004]], plies: 15, layers: 2, strands: 6, strand: 1.9, z: 5, lift: 2.8, colors: BOOT, gloss: 0.12, dome: 2, wobble: 0.9, jitter: 2 });
    s.satin({ from: [[512, 951], [527, 958], [536, 974]], to: [[508, 1005], [522, 1001], [537, 994]], plies: 7, layers: 2, strands: 6, strand: 1.9, z: 4.6, lift: 2.6, colors: [...RUST, BOOT[0]], gloss: 0.3, bend: -2, dome: 1 });

    // face and hair turn at the neck
    s.joint = 1;
    s.layer = 0;

    // face: two bundles that meet at the chin, light in front and brown behind
    s.satin({ from: [[446, 308], [458, 322], [474, 340]], to: [[446, 372], [454, 379], [468, 364]], plies: 9, layers: 2, strands: 6, strand: 1.6, z: 3, lift: 2, colors: SKIN_DARK, gloss: 0.4, bend: 4, jitter: 0.8, twist: 0.25 });
    s.satin({ from: [[458, 322], [473, 338], [476, 350]], to: [[453, 379], [458, 376], [466, 366]], plies: 7, layers: 2, strands: 6, strand: 1.5, z: 4, lift: 2.6, colors: SKIN_DARK, gloss: 0.5, bend: -1.5, jitter: 0.7, twist: 0.25 });
    s.satin({ from: [[446, 307], [450, 314], [455, 322]], to: [[448, 375], [452, 379], [456, 380]], plies: 5, layers: 2, strands: 7, strand: 1.4, z: 4.6, lift: 3.2, colors: SKIN, gloss: 0.75, bend: 5.5, jitter: 0.6, twist: 0.25, ends: 0.35 });

    // hair: long strands off the crown, a small bun behind
    s.satin({ from: [[519, 311], [528, 318], [537, 329]], to: [[518, 357], [525, 354], [533, 345]], plies: 6, layers: 2, strands: 7, strand: 1.7, z: 4.5, lift: 3.4, colors: HAIR, gloss: 0.5, bend: -4, jitter: 1.3 });
    s.satin({ from: [[448, 306], [450, 296], [463, 289], [475, 285], [489, 278], [502, 284], [514, 298], [523, 314]], to: [[459, 330], [471, 341], [476, 354], [478, 368], [493, 374], [508, 374], [519, 370], [525, 357]], plies: 19, layers: 2, strands: 8, strand: 1.7, z: 5.5, lift: 3.8, colors: HAIR, gloss: 0.62, bend: -2.5, dome: 2.6, jitter: 1.9, twist: 0.7, wobble: 0.6 });

    s.joint = 0;
    s.layer = 0;
    s.base = 3.5; // from here on, sewn over the coat

    // lapel and the dark line where the sleeve meets the body
    s.layer = 1; // the lapel runs up over the shoulder
    s.ply([[534, 400], [512, 414], [484, 434], [462, 462], [446, 487]], { width: 9.5, strands: 13, strand: 1.7, z: 9, lift: 2.6, twist: 0.8, colors: BROWN, gloss: 0.4, ends: 0.85 });
    s.joint = 2;
    s.layer = 1;
    s.ply([[490, 436], [497, 480], [498, 545], [500, 590], [503, 634]], { width: 10, strands: 14, strand: 1.8, z: 10, lift: 2.6, twist: 0.7, colors: BROWN, gloss: 0.42, ends: 0.8 });
    s.ply([[508, 453], [522, 460], [533, 468]], { width: 1.6, strands: 2, strand: 1.1, z: 14.5, lift: 1, colors: BROWN, gloss: 0.3 });
    s.ply([[500, 640], [503, 664], [508, 690]], { width: 5, strands: 7, strand: 1.6, z: 9, lift: 2, colors: BLACK, gloss: 0.3 });

    s.joint = 0;
    s.layer = 0;

    // pocket
    s.ply([[464, 616], [480, 627], [500, 645]], { width: 6, strands: 8, strand: 1.7, z: 10, lift: 2.4, twist: 0.5, colors: BLACK, gloss: 0.5 });

    // buttons: a few short passes through the same hole
    const button = (x: number, y: number, tilt: number) => {
      for (let i = 0; i < 4; i++) {
        const a = tilt + s.spread(0.28);
        const d = (i - 1.5) * 2.2;
        const l = 8.5 - Math.abs(i - 1.5) * 1.6;
        const c: Pt = [x - Math.sin(a) * d, y + Math.cos(a) * d];
        s.ply([[c[0] - Math.cos(a) * l, c[1] - Math.sin(a) * l], c, [c[0] + Math.cos(a) * l, c[1] + Math.sin(a) * l]], {
          width: 4, strands: 6, strand: 1.6, z: 8.2, lift: 2.6, colors: BLACK, gloss: 0.35, ends: 0.5,
        });
      }
    };
    button(451, 513, -1.0);
    button(440, 572, 1.0);
    button(438, 616, 1.2);
    button(446, 677, -1.05);

    s.layer = 1;
    // scarf: a loop round the neck, then one long variegated tail
    s.satin({ from: [[511, 384], [508, 392], [501, 400]], to: [[427, 414], [430, 424], [443, 428]], plies: 7, layers: 2, strands: 8, strand: 1.6, z: 13, lift: 3, colors: [...TEAL, ...NAVY, ...NAVY], gloss: 0.6, bend: -7, twist: 0.5 });
    s.satin({ from: [[474, 379], [473, 385], [478, 391]], to: [[509, 370], [512, 377], [508, 386]], plies: 5, layers: 2, strands: 7, strand: 1.5, z: 15, lift: 3, colors: SKY, gloss: 0.9, bend: -1.5, twist: 0.3 });
    s.satin({ from: [[480, 391], [478, 398]], to: [[508, 385], [503, 398]], plies: 3, layers: 2, strands: 7, strand: 1.5, z: 14.6, lift: 2.4, colors: ["#2a6365", "#235258", "#357672", "#1c414b"], gloss: 0.7 });

    s.ply([[446, 420], [442, 462], [432, 508], [424, 556], [412, 606]], { width: 15, strands: 18, strand: 2.1, z: 9.5, lift: 3, twist: 0.5, colors: [...NAVY, ...TEAL], gloss: 0.5, ends: 0.5 });
    s.ply([[446, 424], [441, 462], [434, 500], [428, 530]], { width: 6, strands: 9, strand: 1.5, z: 12, lift: 2.4, twist: 0.4, colors: ["#235258", "#2a6365", "#1c414b", "#357672"], gloss: 0.7, ends: 0.7 });
    const tail = (k: number) => (k < 0.28 ? ["#3f6488", "#4c7298", "#33526f", "#5b83a8"] : k < 0.42 ? ["#2f5577", "#3a6288", "#27486a", "#4c78a3"] : k < 0.86 ? SKY : TEAL);
    s.ply([[452, 412], [432, 436], [416, 474], [408, 520], [402, 570], [405, 602]], { width: 16, strands: 20, strand: 2.1, z: 12, lift: 3.4, twist: 0.35, colors: SKY, ramp: tail, gloss: 0.9, ends: 0.45 });
    s.ply([[424, 452], [414, 492], [412, 530], [412, 570], [408, 598]], { width: 11, strands: 13, strand: 2, z: 12.4, lift: 3, twist: 0.6, colors: SKY, ramp: (k) => (k < 0.25 ? ["#2f5577", "#27486a"] : k < 0.8 ? SKY : TEAL), gloss: 0.9, ends: 0.7 });
    s.ply([[419, 586], [410, 603], [398, 612], [386, 619]], { width: 7, strands: 9, strand: 1.6, z: 11.5, lift: 2.4, colors: [...NAVY, ...BLACK], gloss: 0.4, ends: 0.75 });

    s.joint = 3;
    s.layer = 1;
    // bag: handle, flap, clasp, and the threads that came loose
    const navy = ["#141a30", "#1b2340", "#10152a", "#232d4e"];
    s.ply([[517, 706], [500, 716], [482, 731]], { width: 4.2, strands: 6, strand: 1.4, z: 15, lift: 2.4, colors: navy, gloss: 0.45 });
    s.ply([[544, 704], [556, 714], [568, 728]], { width: 3, strands: 5, strand: 1.2, z: 15, lift: 2.4, colors: navy, gloss: 0.45 });
    s.ply([[493, 727], [513, 752], [533, 785]], { width: 4.4, strands: 6, strand: 1.4, z: 17.6, lift: 2, colors: [...navy, "#39456f"], gloss: 0.5 });
    s.ply([[566, 728], [552, 742], [536, 758]], { width: 4, strands: 6, strand: 1.4, z: 17.6, lift: 2, colors: navy, gloss: 0.5 });
    s.ply([[533, 749], [531, 766], [533, 786]], { width: 6, strands: 7, strand: 1.5, z: 18.6, lift: 1.6, colors: BLACK, gloss: 0.3 });
    s.ply([[537, 751], [535.5, 766], [533.5, 781]], { width: 5, strands: 6, strand: 1.6, z: 20, lift: 2.2, colors: ["#6b6638", "#86804f", "#4c4926", "#a9a37c"], gloss: 0.7, twist: 0.4, ends: 0.35 });
    s.ply([[560, 792], [568, 806], [581, 818]], { width: 4.4, strands: 6, strand: 1.4, z: 17.4, lift: 2, colors: navy, gloss: 0.4, ends: 0.5 });
    s.ply([[582, 801], [586, 791], [589, 786], [591, 779], [596, 772]], { width: 1.8, strands: 3, strand: 1, z: 4, lift: 3, colors: navy, gloss: 0.3, wobble: 0.8 });
    s.ply([[543, 812], [546, 822], [543, 832], [548, 842], [545, 852], [549, 861]], { width: 2, strands: 3, strand: 1.2, z: 4, lift: 1.6, colors: ["#c9c6ad", "#ded9c0", "#a89a6a"], gloss: 0.5, wobble: 0.6 });

    s.joint = 2;
    s.layer = 1;
    // hand: satin across the cuff
    s.satin({ from: [[511, 683], [513, 695], [515, 706]], to: [[558, 675], [560, 687], [559, 699]], plies: 6, layers: 2, strands: 8, strand: 1.6, z: 15, lift: 4.2, colors: SKIN, ramp: (k) => (k < 0.55 ? ["#7d5348", "#916557", "#6c463c", "#9f7363"] : SKIN), gloss: 0.85, bend: 1.6, dome: 1.6, jitter: 0.5, twist: 0.2, ends: 0.12, ragged: 0.02, wobble: 0.2 });

    // a few passes thrown across the crown at another angle
    for (let i = 0; i < 9; i++) {
      const x = 462 + i * 6 + s.spread(3);
      const y = 291 + Math.abs(i - 4) * 2.5 + s.spread(4);
      s.ply([[x, y], [x + 5 + s.spread(3), y + 24], [x + 11 + s.spread(4), y + 40 + s.rand() * 34 - Math.abs(i - 3) * 4]], { width: 4.5, strands: 4, strand: 1.6, z: 9.6, lift: 2, colors: HAIR, gloss: 0.8, twist: 0.6, ends: 0.8, wobble: 0.7 });
    }

    // lint and stray filaments
    s.base = 0;
    s.joint = 1;
    s.layer = 0;
    s.fuzz([[536, 312], [540, 345], [520, 372]], 14, { length: 9, z: 4, colors: HAIR, alpha: 0.6 });
    s.joint = 0;
    s.layer = 0;
    s.fuzz([[446, 860], [452, 930], [442, 960], [398, 985]], 24, { length: 9, z: 4, colors: TROUSER, alpha: 0.5 });
    s.fuzz([[530, 870], [533, 940], [540, 990], [500, 1012], [420, 1002]], 30, { length: 9, z: 4, colors: [...RUST, ...TROUSER], alpha: 0.5 });
    s.fuzz([[406, 628], [410, 665], [404, 706]], 130, { length: 13, z: 4.5, colors: BROWN, alpha: 0.5, width: 0.7 });
    s.joint = 1;
    s.layer = 0;
    s.fuzz([[436, 330], [440, 372]], 16, { length: 9, z: 3, colors: SKIN_DARK, alpha: 0.45 });
    s.joint = 0;
    s.layer = 0;
    s.base = 3.5;
    s.fuzz([[396, 560], [404, 480], [430, 430]], 14, { length: 10, z: 8, colors: [...SKY, ...TEAL], alpha: 0.5 });
    s.joint = 2;
    s.layer = 1;
    s.fuzz([[568, 450], [569, 640]], 14, { length: 6, z: 8, colors: ["#d8d5c0", "#8c7a4a", "#7a3f22"], alpha: 0.8, width: 0.8 });
    s.joint = 0;
    s.layer = 0;
    s.fuzz(HEM, 16, { length: 7, z: 5, colors: ["#d8d5c0", "#a08a4e", "#c9c6ad"], alpha: 0.8, width: 0.8 });
  },
};
