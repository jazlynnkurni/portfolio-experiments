import type { Blot, Figure, Pt } from "../stitches";

// Traced from the second reference photo, in its own pixels (822 x 1098, y down).
// Skin, swimsuit and shadow are cut scraps of three different cloths.

const BLONDE = ["#cdbd94", "#b9a87a", "#dccfab", "#a89566", "#e6dabb"];
const BLONDE_DARK = ["#a8965f", "#978450", "#b5a36d"];
const PEACH = ["#cf8259", "#dc946c", "#b96c46", "#e6a883"];
const TAN = ["#9a6e50", "#ab8062", "#80573d", "#c49b7a"];
const PINK = ["#c63a78", "#d44e8a", "#ad2b64", "#e070a0"];
const ROSE = ["#bf5680", "#ce6a92", "#ad466e", "#d987a6"];
const BLACK = ["#040404", "#070606", "#030303"];
const SEAM = ["#0a0606", "#100a08", "#060404"];
const GOLD = ["#86590f", "#a9771c", "#5c3b08", "#cb9b38"];

const RED = "#b81b22";
const PALE = "#cfaaa6";
const LEAF = "#54803a";
const PLUM = "#84104c";
const DARK = "#4a1229";

const PRINT: Blot[] = [
  { at: [0, 0], size: [1, 1], color: "#b85079" },
  // poppies
  { at: [517, 572], size: [24, 30], color: RED },
  { at: [563, 588], size: [22, 15], color: RED },
  { at: [502, 631], size: [27, 23], color: RED },
  { at: [594, 626], size: [12, 27], turn: -0.35, color: RED },
  { at: [597, 672], size: [16, 12], color: RED },
  { at: [583, 686], size: [15, 9], turn: -0.3, color: RED },
  { at: [553, 705], size: [16, 11], color: RED },
  // plum petals
  { at: [584, 592], size: [6, 16], color: PLUM },
  { at: [565, 617], size: [16, 11], turn: -0.5, color: PLUM },
  { at: [464, 650], size: [9, 19], color: "#9a1a5c" },
  { at: [506, 676], size: [15, 8], turn: 0.8, color: PLUM },
  // pale throats
  { at: [518, 581], size: [13, 17], color: PALE },
  { at: [567, 591], size: [11, 9], color: PALE },
  { at: [505, 631], size: [12, 13], color: PALE },
  { at: [555, 717], size: [10, 4], color: PALE },
  { at: [583, 702], size: [8, 7], color: PALE },
  { at: [599, 656], size: [10, 6], color: PALE },
  // leaves
  { at: [460, 546], size: [9, 10], color: LEAF },
  { at: [483, 563], size: [9, 14], color: LEAF },
  { at: [459, 578], size: [6, 14], color: LEAF },
  { at: [540, 546], size: [11, 5], color: LEAF },
  { at: [568, 566], size: [17, 5], color: LEAF },
  { at: [559, 634], size: [14, 5], turn: 0.1, color: LEAF },
  // inked outlines and hearts
  { at: [515, 581], size: [6, 6], color: DARK },
  { at: [570, 592], size: [5, 5], color: DARK },
  { at: [501, 628], size: [5, 6], color: DARK },
  { at: [554, 563], size: [6, 3], color: DARK },
  { at: [494, 570], size: [3, 8], color: DARK },
  { at: [456, 562], size: [7, 3], color: DARK },
  { at: [529, 637], size: [3.5, 9], turn: 0.5, color: DARK },
  { at: [578, 630], size: [3, 10], color: DARK },
  { at: [504, 658], size: [6, 2.4], color: DARK },
  { at: [474, 637], size: [4, 10], turn: -0.4, color: DARK },
  { at: [553, 694], size: [14, 3.4], color: DARK },
  { at: [579, 675], size: [6, 6], color: DARK },
  { at: [517, 674], size: [3, 10], turn: -0.4, color: DARK },
  { at: [548, 612], size: [3, 7], turn: -0.5, color: DARK },
];

export const womanInSwimsuit: Figure = {
  center: [590, 655],
  height: 820,
  minWidth: 470,
  hit: [406, 336, 668, 976],
  linen: {
    pitch: [8.2, 11.2],
    weave: [1, 0.01, -0.06, 1],
    tint: [0.965, 0.865, 0.78],
    hole: 1.25,
    taper: 0.78,
    thread: [1.02, 1.0, 0.08, 0.4],
    valley: [335, 170, 0.2],
    pool: 0.62,
    seed: 4,
  },
  print: PRINT,
  joints: [
    { at: [514, 434], soft: 14 }, // 1 head, at the neck
    { at: [478, 452], soft: 60 }, // 2 left arm, at the shoulder
    { at: [592, 462], soft: 60 }, // 3 right arm
  ],
  // she glances round and lets her elbows out, then settles
  poses: [
    [2.5, 1, 0],
    [6, 2.5, -1.5],
    [7, 3.5, -3.5],
    [5, 2.5, -4],
    [2, 0.5, -2],
    [-1, -0.6, 0.6],
  ],
  patches: [
    {
      // the organza shadow, lying on the linen
      kind: "sheer", pitch: [3.3, 3.3], tilt: -25, z: 2.2, seed: 9,
      outline: [[532, 962], [547, 946], [591, 938], [628, 942], [657, 921], [712, 913], [756, 887], [788, 864], [806, 886], [797, 915], [749, 945], [709, 973], [696, 966], [628, 968], [575, 958]],
    },
    {
      // left leg
      kind: "skin", pitch: [4.8, 4.8], tilt: 3, z: 4, seed: 31,
      outline: [[460, 664], [500, 660], [560, 700], [546, 734], [540, 766], [537, 797], [538, 840], [538, 874], [531, 893], [527, 932], [531, 960], [499, 972], [477, 968], [475, 959], [497, 937], [494, 906], [492, 868], [487, 840], [484, 797], [470, 754], [460, 727], [455, 687]],
    },
    {
      // right leg
      kind: "skin", pitch: [4.8, 4.8], tilt: -3, z: 4, seed: 37,
      outline: [[560, 700], [600, 676], [610, 690], [617, 724], [621, 754], [617, 785], [618, 817], [627, 862], [629, 874], [624, 900], [625, 948], [610, 958], [589, 952], [594, 929], [591, 893], [583, 853], [572, 824], [568, 794], [560, 770], [552, 745], [556, 716]],
    },
    {
      // back
      kind: "skin", pitch: [4.7, 4.7], tilt: 24, z: 5, seed: 41,
      outline: [[501, 433], [520, 440], [540, 442], [573, 447], [589, 456], [600, 468], [600, 500], [594, 548], [530, 552], [462, 546], [462, 520], [470, 480], [467, 452], [487, 440]],
    },
    {
      // swimsuit
      kind: "print", pitch: [3.9, 3.9], tilt: 1, z: 8, seed: 2,
      outline: [[450, 535], [476, 539], [502, 542], [531, 543], [591, 543], [589, 581], [592, 608], [601, 626], [611, 640], [613, 669], [610, 686], [589, 694], [574, 714], [568, 725], [555, 717], [543, 720], [520, 694], [495, 675], [478, 664], [456, 666], [456, 640], [465, 620], [472, 602], [459, 588], [448, 562]],
    },
    {
      // left arm
      kind: "skin", pitch: [4.7, 4.7], tilt: 20, joint: 2, layer: 1, z: 8.5, seed: 43,
      outline: [[485, 441], [461, 456], [441, 485], [414, 521], [412, 544], [422, 576], [434, 607], [446, 616], [459, 607], [455, 584], [448, 570], [449, 544], [461, 525], [470, 507], [476, 477], [488, 452]],
    },
    {
      // right arm
      kind: "skin", pitch: [4.7, 4.7], tilt: 28, joint: 3, layer: 1, z: 8.5, seed: 47,
      outline: [[582, 451], [592, 457], [603, 473], [627, 497], [645, 519], [658, 544], [664, 568], [660, 586], [639, 608], [611, 638], [601, 617], [611, 596], [621, 580], [619, 568], [609, 556], [595, 544], [587, 540], [593, 489], [584, 466]],
    },
  ],

  stitch(s) {
    // the sole of her right foot
    s.ply([[588, 957], [607, 961], [627, 957]], { width: 11, strands: 9, strand: 1.8, z: 1.6, lift: 2.2, colors: TAN, gloss: 0.35, ends: 0.55, twist: 0.3, solid: true });
    // knots that hold the shadow down
    for (const [x, y] of [[687, 937], [759, 893], [764, 927], [577, 953]] as Pt[]) {
      s.ply([[x - 2.5, y - 4], [x, y], [x + 2, y + 4]], { width: 4, strands: 5, strand: 1.4, z: 3.4, lift: 2, colors: BLACK, gloss: 0.3 });
    }

    s.joint = 1;
    // neck and cheek
    s.satin({ from: [[492, 403], [499, 401], [508, 402]], to: [[493, 431], [499, 434], [507, 430]], plies: 4, layers: 2, strands: 7, strand: 1.4, z: 5, lift: 2.6, colors: PEACH, solid: true, gloss: 0.6, twist: 0.25, jitter: 0.8 });
    // hair: a dark bed, then fat glossy plies laid in three directions
    const fat = { strands: 11, strand: 1.6, colors: BLONDE, gloss: 0.75, solid: true, twist: 0.16, ragged: 0.02, wobble: 0.3 };
    s.satin({ from: [[530, 345], [552, 342], [571, 358], [575, 384]], to: [[492, 366], [494, 392], [510, 420], [544, 424]], plies: 13, strands: 7, strand: 1.8, z: 4.6, lift: 2, colors: BLONDE_DARK, gloss: 0.2, jitter: 1 });
    s.satin({ ...fat, from: [[527, 345], [534, 347], [537, 361], [542, 386]], to: [[489, 363], [489, 388], [499, 406], [511, 421]], plies: 9, layers: 2, z: 7.4, lift: 3.6, bend: 2, dome: 1.5, jitter: 2, overlap: 1.12 });
    s.satin({ ...fat, from: [[559, 385], [573, 396], [567, 409]], to: [[511, 419], [522, 428], [545, 430]], plies: 5, layers: 2, z: 8, lift: 3.2, bend: 2.5, jitter: 2, overlap: 1.12 });
    s.satin({ ...fat, from: [[537, 344], [549, 341], [562, 346], [571, 357]], to: [[542, 382], [553, 391], [568, 400], [575, 396]], plies: 6, layers: 2, z: 9, lift: 3.6, bend: -5, dome: 1, jitter: 2, overlap: 1.12 });
    // sunglasses
    s.ply([[485, 384], [481, 399], [487, 416]], { width: 9, strands: 12, strand: 1.6, z: 9, lift: 4, colors: BLACK, gloss: 0.28, solid: true, twist: 0.2, ends: 0.35, ragged: 0.02 });
    s.ply([[485, 406], [492, 403], [501, 398]], { width: 3, strands: 4, strand: 1.2, z: 13, lift: 1.6, colors: BLACK, gloss: 0.15 });
    s.fuzz([[491, 362], [532, 343], [572, 360], [575, 392], [548, 430]], 26, { length: 11, z: 9, colors: BLONDE, alpha: 0.6 });

    s.joint = 0;
    // nape and bow
    s.satin({ from: [[503, 432], [506, 440]], to: [[543, 426], [541, 432]], plies: 3, layers: 2, strands: 7, strand: 1.4, z: 9, lift: 3, colors: PEACH, solid: true, gloss: 0.7, bend: -1.5, twist: 0.25 });
    s.ply([[525, 436], [533, 444], [544, 456]], { width: 7, strands: 11, strand: 1.4, z: 11, lift: 3.4, colors: PINK, gloss: 0.9, solid: true, twist: 0.2, ends: 0.35, ragged: 0.02 });
    s.ply([[531, 442], [533, 456], [532, 473]], { width: 7, strands: 11, strand: 1.4, z: 10.4, lift: 3.2, colors: PINK, gloss: 0.9, solid: true, twist: 0.2, ends: 0.4, ragged: 0.02 });

    // the dark lines where the arms leave the back
    s.layer = 1;
    s.ply([[474, 478], [470, 504], [462, 524]], { width: 4.6, strands: 6, strand: 1.4, z: 12.5, lift: 2, colors: SEAM, gloss: 0.12, ends: 0.8 });
    s.ply([[596, 484], [593, 510], [588, 536]], { width: 4, strands: 5, strand: 1.4, z: 12.5, lift: 2, colors: SEAM, gloss: 0.12, ends: 0.8 });
    s.layer = 0;

    // belt, the fold under the suit, and the pink stitches over the print
    s.ply([[470, 606], [496, 601.5], [545, 598]], { width: 5.4, strands: 8, strand: 1.4, z: 12.5, lift: 2.4, colors: BLACK, gloss: 0.15, ends: 0.8 });
    s.ply([[538, 599], [562, 597.5], [585, 597.5]], { width: 2.2, strands: 4, strand: 1, z: 12.5, lift: 1.8, colors: SEAM, gloss: 0.12 });
    s.ply([[502, 700], [520, 709], [540, 720]], { width: 8, strands: 11, strand: 1.6, z: 6.4, lift: 2, colors: BLACK, gloss: 0.08, ends: 0.85 });
    s.ply([[536, 635], [556, 640], [577, 646]], { width: 5.6, strands: 9, strand: 1.4, z: 13, lift: 2.8, colors: ROSE, gloss: 0.8, solid: true, twist: 0.2 });
    s.ply([[524, 654], [550, 654], [577, 655]], { width: 5.6, strands: 9, strand: 1.4, z: 13, lift: 2.8, colors: ROSE, gloss: 0.8, solid: true, twist: 0.2 });
    s.ply([[570, 668], [572, 674], [575, 681]], { width: 3.6, strands: 6, strand: 1.3, z: 13, lift: 2.2, colors: ROSE, gloss: 0.8, solid: true });
    s.ply([[515, 582], [518, 579], [522, 578]], { width: 5, strands: 6, strand: 1.3, z: 13, lift: 2, colors: ROSE, gloss: 0.8, solid: true });
    s.ply([[504, 632], [507, 630], [510, 628]], { width: 5, strands: 6, strand: 1.3, z: 13, lift: 2, colors: ROSE, gloss: 0.8, solid: true });

    // left hand, bracelet, and two pale catches on the arms
    s.joint = 2;
    s.layer = 1;
    s.satin({ from: [[434, 624], [448, 624]], to: [[441, 656], [457, 667]], plies: 4, layers: 2, strands: 7, strand: 1.4, z: 7, lift: 3, colors: TAN, gloss: 0.6, twist: 0.3, bend: 1.5 });
    for (let i = 0; i < 9; i++) {
      const y = 611 + i * 1.9 + s.spread(1.6);
      s.ply([[425 + s.spread(3), y + 5 + s.spread(3)], [443, y + s.spread(5)], [462 + s.spread(3), y - 4 + s.spread(4)]], { width: 2.4, strands: 2, strand: 1, z: 13 + s.rand() * 2, lift: 3, colors: GOLD, gloss: 1, wobble: 0.8 });
    }
    s.fuzz([[426, 626], [444, 616], [462, 612]], 26, { length: 13, z: 15, colors: GOLD, alpha: 0.9, width: 0.8 });
    s.ply([[448, 517], [440, 524], [431, 533]], { width: 2.4, strands: 3, strand: 1.1, z: 13, lift: 1.6, colors: TAN, gloss: 0.8 });
    s.joint = 3;
    s.ply([[646, 578], [654, 581], [662, 580]], { width: 2.4, strands: 3, strand: 1.1, z: 13, lift: 1.6, colors: TAN, gloss: 0.8 });

    // what else was left on the linen: a dark snip and a pale knot
    s.joint = 0;
    s.layer = 0;
    s.ply([[420, 184], [429, 191], [439, 201]], { width: 2.6, strands: 3, strand: 1.2, z: 2.6, lift: 1.4, colors: ["#4a3a2c", "#2f241b"], gloss: 0.4 });
    s.ply([[366, 532], [369, 545], [367, 559]], { width: 11, strands: 14, strand: 1.8, z: 2.4, lift: 3, colors: ["#a99a8a", "#988a7b", "#b8aa9b"], gloss: 0.3, twist: 0.8, ends: 0.8 });

    // whiskers at the end of the organza
    for (let i = 0; i < 16; i++) {
      const t = s.rand();
      const x = 786 + t * 22;
      const y = 872 + t * 32 + s.spread(4);
      s.ply([[x - 12, y + 5.6], [x, y], [x + 7 + s.rand() * 9, y - 4 - s.rand() * 4]], { width: 0.9, strands: 1, strand: 0.8, z: 2.6, lift: 0.8, colors: BLACK, gloss: 0.3, wobble: 0.1 });
    }
    s.fuzz([[456, 690], [470, 754], [487, 840], [494, 906]], 14, { length: 6, z: 6, colors: ["#b97a5c", "#8a3a2c", "#c89a4c"], alpha: 0.7, width: 0.7 });
    s.fuzz([[612, 690], [620, 754], [628, 874]], 14, { length: 6, z: 6, colors: ["#b97a5c", "#8a3a2c", "#c89a4c"], alpha: 0.7, width: 0.7 });
  },
};
