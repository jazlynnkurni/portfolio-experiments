/*
  BOOGIE RIG
  ----------
  The first row of the AMi Vol.1 cover, five airbrushed dancers, rebuilt as
  paper-puppet rigs. Every number here is a pixel on the 736 x 736 reference
  (public/boogie/reference.jpg), so at rest each dancer sits exactly on top of
  the one in the picture and the stretcher can line the two up.

  A part is a soft blob (an ellipse or a capsule) hung on a bone. Bones rotate
  about their pivot and may shift a little. Legs are solved with two-bone IK so
  the feet stay planted on the floor while the hips bounce, and a lifted foot
  is just a target that moves.

  pose(b) takes the beat count and returns the offsets from rest. At b = 0
  every offset is zero, which is the picture.
*/

export const BPM = 112;

type Ellipse = { k: "e"; cx: number; cy: number; rx: number; ry: number; rot?: number };
type Capsule = { k: "c"; ax: number; ay: number; bx: number; by: number; r: number };

export type Part = (Ellipse | Capsule) & {
  bone: string;
  color: string;
  /** airbrush softness, in reference pixels */
  blur: number;
  /** speckled grain through the paint, like the brown trousers */
  grain?: boolean;
  /** overspray: a speckled halo this many pixels wider than the part */
  spray?: number;
};

export type Bone = { id: string; parent: string | null; px: number; py: number };

type Pt = [number, number];
export type Leg = {
  side: "L" | "R";
  thigh: string;
  shin: string;
  foot: string;
  hip: Pt;
  knee: Pt;
  ankle: Pt;
  /** which way the knee folds when the leg is straight at rest: +1 left, -1 right */
  bend: 1 | -1;
};

export type BonePose = { r?: number; x?: number; y?: number };
/** a foot target, as an offset from its rest ankle. k picks the way the knee
    folds (+1 left, -1 right); without it the leg folds the way it rests */
export type FootPose = { x?: number; y?: number; r?: number; k?: number };
export type Pose = {
  bones: Record<string, BonePose>;
  feet?: Partial<Record<"L" | "R", FootPose>>;
  /** 0: feet are planted on the floor. 1: feet ride with the hips (offsets in
      body space), for moves where the legs leave the floor, like a headspin */
  follow?: number;
  /** a turn about a vertical axis, drawn as a squash of x about `axis`:
      c = cos(turn), so 1 is facing front, 0 is side on, -1 is facing back */
  spin?: { c: number; axis: number };
};

/** a second move: b is the shared beat, e is beats since this dancer began it */
export type Move = { name: string; pose: (b: number, e: number) => Pose };

export type Figure = {
  id: string;
  /** the floor line under this dancer; the reflection mirrors about it */
  ground: number;
  bones: Bone[];
  legs: Leg[];
  parts: Part[];
  pose: (b: number) => Pose;
};

/** the way a leg folds when nothing says otherwise: the way it rests */
export function restSign(L: Leg): 1 | -1 {
  const rest1 = Math.atan2(L.knee[1] - L.hip[1], L.knee[0] - L.hip[0]);
  const base = Math.atan2(L.ankle[1] - L.hip[1], L.ankle[0] - L.hip[0]);
  const bend = Math.atan2(Math.sin(rest1 - base), Math.cos(rest1 - base));
  return Math.abs(bend) > 0.02 ? (bend > 0 ? 1 : -1) : L.bend;
}

const mix = (a: number, b: number, w: number) => a + (b - a) * w;

/** w of the way from pose a to pose b, channel by channel */
export function blendPose(fig: Figure, a: Pose, b: Pose, w: number): Pose {
  if (w <= 0) return a;
  if (w >= 1) return b;
  const bones: Record<string, BonePose> = {};
  for (const id of new Set([...Object.keys(a.bones), ...Object.keys(b.bones)])) {
    const p = a.bones[id] ?? {}, q = b.bones[id] ?? {};
    bones[id] = { r: mix(p.r ?? 0, q.r ?? 0, w), x: mix(p.x ?? 0, q.x ?? 0, w), y: mix(p.y ?? 0, q.y ?? 0, w) };
  }
  const feet: Partial<Record<"L" | "R", FootPose>> = {};
  for (const L of fig.legs) {
    const p = a.feet?.[L.side] ?? {}, q = b.feet?.[L.side] ?? {}, k0 = restSign(L);
    feet[L.side] = {
      x: mix(p.x ?? 0, q.x ?? 0, w),
      y: mix(p.y ?? 0, q.y ?? 0, w),
      r: mix(p.r ?? 0, q.r ?? 0, w),
      k: mix(p.k ?? k0, q.k ?? k0, w),
    };
  }
  const axis = b.spin?.axis ?? a.spin?.axis ?? 0;
  return {
    bones,
    feet,
    follow: mix(a.follow ?? 0, b.follow ?? 0, w),
    spin: a.spin || b.spin ? { c: mix(a.spin?.c ?? 1, b.spin?.c ?? 1, w), axis } : undefined,
  };
}

const { sin, PI, max } = Math;

/* every head is the same size and sits the same gap above its shoulders */
const HEAD = { rx: 7, ry: 8.5, neck: 2 };
/** a head centred at x, its chin `neck` above the top of the shoulders */
function head(cx: number, shoulderTop: number, rot = 0): Ellipse {
  return { k: "e", cx, cy: shoulderTop - HEAD.neck - HEAD.ry, rx: HEAD.rx, ry: HEAD.ry, rot };
}
/** 0 on the beat, 1 between beats */
const dip = (b: number) => sin(PI * b) ** 2;
/** a lift that only happens on every other beat */
const lift = (b: number, phase = 0) => max(0, sin(PI * (b + phase))) ** 2;

function legBones(prefix: string, hip: Pt, knee: Pt, ankle: Pt): Bone[] {
  return [
    { id: `thigh${prefix}`, parent: "root", px: hip[0], py: hip[1] },
    { id: `shin${prefix}`, parent: `thigh${prefix}`, px: knee[0], py: knee[1] },
    { id: `foot${prefix}`, parent: `shin${prefix}`, px: ankle[0], py: ankle[1] },
  ];
}
function leg(side: "L" | "R", hip: Pt, knee: Pt, ankle: Pt, bend: 1 | -1): Leg {
  return { side, thigh: `thigh${side}`, shin: `shin${side}`, foot: `foot${side}`, hip, knee, ankle, bend };
}

/* 01 · red shirt, green trousers, magenta shoe, one heel kicked up behind */
const red: Figure = (() => {
  const hipL: Pt = [66, 116], kneeL: Pt = [68, 147], ankL: Pt = [66, 171];
  const hipR: Pt = [76, 116], kneeR: Pt = [80, 136], ankR: Pt = [82, 141];
  return {
    id: "red",
    ground: 182,
    bones: [
      { id: "root", parent: null, px: 70, py: 110 },
      { id: "torso", parent: "root", px: 70, py: 106 },
      { id: "head", parent: "torso", px: 75, py: 56 },
      { id: "armA", parent: "torso", px: 78, py: 64 },
      { id: "armB", parent: "torso", px: 80, py: 68 },
      ...legBones("L", hipL, kneeL, ankL),
      ...legBones("R", hipR, kneeR, ankR),
    ],
    legs: [leg("L", hipL, kneeL, ankL, -1), leg("R", hipR, kneeR, ankR, -1)],
    parts: [
      { bone: "thighR", k: "c", ax: 76, ay: 118, bx: 80, by: 136, r: 8, color: "#2FE04C", blur: 3 },
      { bone: "footR", k: "e", cx: 82, cy: 142, rx: 5, ry: 3.4, rot: 30, color: "#6E1428", blur: 1.6 },
      { bone: "root", k: "e", cx: 68, cy: 120, rx: 16, ry: 12, color: "#2FE04C", blur: 3.2 },
      { bone: "thighL", k: "c", ax: 64, ay: 118, bx: 68, by: 147, r: 10, color: "#2FE04C", blur: 3.2 },
      { bone: "shinL", k: "c", ax: 68, ay: 147, bx: 66, by: 171, r: 6.5, color: "#2FE04C", blur: 3 },
      { bone: "footL", k: "e", cx: 66, cy: 176, rx: 7.5, ry: 4.5, rot: 58, color: "#D9007E", blur: 1.8 },
      { bone: "armA", k: "e", cx: 91, cy: 72, rx: 6.5, ry: 4.6, rot: -15, color: "#E6D43C", blur: 2.2 },
      { bone: "torso", k: "c", ax: 70, ay: 71, bx: 70, by: 96, r: 14, color: "#FF0A1C", blur: 3.2 },
      { bone: "armB", k: "c", ax: 81, ay: 73, bx: 88, by: 91, r: 7.5, color: "#FF0A1C", blur: 3 },
      { bone: "armB", k: "e", cx: 90, cy: 102, rx: 5, ry: 7.5, rot: -5, color: "#E6D43C", blur: 2.2 },
      { bone: "head", ...head(77, 58.9, 10), color: "#E8D23A", blur: 2.4 },
    ],
    pose: (b) => ({
      bones: {
        root: { x: 1.5 * sin(PI * b), y: 3 * dip(b), r: 3 * sin(PI * b) },
        torso: { r: -2 * sin(PI * b) },
        head: { r: 6 * sin(2 * PI * b + 0.6) },
        armA: { r: -16 * sin(PI * b) },
        armB: { r: 12 * sin(PI * b) },
      },
      feet: {
        R: { x: 5 * sin(PI * b), y: -3 * lift(b), r: 15 * sin(PI * b) },
      },
    }),
  };
})();

/* 02 · black jacket, white shirt, pink trousers, orange head and hand */
const jacket: Figure = (() => {
  const hipL: Pt = [211, 106], kneeL: Pt = [205, 133], ankL: Pt = [199, 160];
  const hipR: Pt = [227, 106], kneeR: Pt = [226, 133], ankR: Pt = [225, 160];
  return {
    id: "jacket",
    ground: 172,
    bones: [
      { id: "root", parent: null, px: 218, py: 104 },
      { id: "torso", parent: "root", px: 218, py: 104 },
      { id: "head", parent: "torso", px: 218, py: 54 },
      { id: "armL", parent: "torso", px: 210, py: 66 },
      { id: "foreL", parent: "armL", px: 198, py: 85 },
      { id: "armR", parent: "torso", px: 230, py: 68 },
      ...legBones("L", hipL, kneeL, ankL),
      ...legBones("R", hipR, kneeR, ankR),
    ],
    legs: [leg("L", hipL, kneeL, ankL, 1), leg("R", hipR, kneeR, ankR, -1)],
    parts: [
      { bone: "root", k: "e", cx: 219, cy: 108, rx: 14, ry: 7, color: "#F28AE0", blur: 2.2 },
      { bone: "thighL", k: "c", ax: 211, ay: 106, bx: 205, by: 133, r: 8, color: "#F28AE0", blur: 2.2 },
      { bone: "shinL", k: "c", ax: 205, ay: 133, bx: 199, by: 160, r: 7, color: "#F28AE0", blur: 2.2 },
      { bone: "thighR", k: "c", ax: 227, ay: 106, bx: 226, by: 133, r: 8, color: "#F28AE0", blur: 2.2 },
      { bone: "shinR", k: "c", ax: 226, ay: 133, bx: 225, by: 160, r: 7, color: "#F28AE0", blur: 2.2 },
      { bone: "footL", k: "e", cx: 198, cy: 166, rx: 6.5, ry: 5, rot: -30, color: "#0E0805", blur: 1.6 },
      { bone: "footR", k: "e", cx: 224, cy: 166, rx: 7, ry: 4.5, rot: -25, color: "#0E0805", blur: 1.6 },
      { bone: "torso", k: "c", ax: 212, ay: 64, bx: 210, by: 103, r: 4.5, color: "#050302", blur: 1.8 },
      { bone: "armL", k: "c", ax: 210, ay: 66, bx: 198, by: 84, r: 5.5, color: "#050302", blur: 1.8 },
      { bone: "foreL", k: "c", ax: 198, ay: 85, bx: 206, by: 96, r: 5, color: "#050302", blur: 1.8 },
      { bone: "torso", k: "c", ax: 227, ay: 62, bx: 233, by: 92, r: 6, color: "#050302", blur: 1.8 },
      { bone: "armR", k: "c", ax: 231, ay: 70, bx: 243, by: 112, r: 5, color: "#050302", blur: 1.8 },
      { bone: "armR", k: "e", cx: 244, cy: 119, rx: 4.5, ry: 5, color: "#E0651F", blur: 1.6 },
      { bone: "head", ...head(218, 57), color: "#E4520A", blur: 1.8 },
    ],
    pose: (b) => ({
      bones: {
        root: { x: 3 * sin(PI * b), y: 2.5 * dip(b) },
        torso: { r: 4 * sin(2 * PI * b) },
        head: { r: -5 * sin(2 * PI * b) },
        armL: { r: 8 * sin(PI * b) },
        foreL: { r: -15 * sin(2 * PI * b) },
        armR: { r: -10 * sin(PI * b + 0.4) },
      },
      feet: {
        L: { y: -4 * lift(b) },
        R: { y: -4 * lift(b, 1) },
      },
    }),
  };
})();

/* 03 · pink head, blue top, brown sprayed trousers, a pink hand */
const spray: Figure = (() => {
  const hipL: Pt = [351, 122], kneeL: Pt = [349, 145], ankL: Pt = [346, 168];
  const hipR: Pt = [366, 120], kneeR: Pt = [370, 142], ankR: Pt = [374, 163];
  const brown = "#BF4A0C";
  return {
    id: "spray",
    ground: 179,
    bones: [
      { id: "root", parent: null, px: 360, py: 112 },
      { id: "torso", parent: "root", px: 362, py: 108 },
      { id: "head", parent: "torso", px: 356, py: 58 },
      { id: "arm", parent: "torso", px: 360, py: 64 },
      { id: "arm2", parent: "torso", px: 366, py: 64 },
      ...legBones("L", hipL, kneeL, ankL),
      ...legBones("R", hipR, kneeR, ankR),
    ],
    legs: [leg("L", hipL, kneeL, ankL, 1), leg("R", hipR, kneeR, ankR, 1)],
    parts: [
      { bone: "root", k: "e", cx: 360, cy: 121, rx: 15, ry: 9, color: brown, blur: 4.5, grain: true, spray: 6 },
      { bone: "thighL", k: "c", ax: 351, ay: 122, bx: 349, by: 145, r: 11, color: brown, blur: 4.5, grain: true, spray: 6 },
      { bone: "shinL", k: "c", ax: 349, ay: 145, bx: 346, by: 168, r: 10, color: brown, blur: 4.5, grain: true, spray: 6 },
      { bone: "thighR", k: "c", ax: 366, ay: 120, bx: 370, by: 142, r: 10, color: brown, blur: 4.5, grain: true, spray: 6 },
      { bone: "shinR", k: "c", ax: 370, ay: 142, bx: 374, by: 163, r: 10, color: brown, blur: 4.5, grain: true, spray: 6 },
      /* a second hand, hidden behind the top at rest (the cover shows one); it comes out for the dab */
      { bone: "arm2", k: "e", cx: 368, cy: 88, rx: 5, ry: 6.5, color: "#F5559E", blur: 3 },
      { bone: "torso", k: "c", ax: 364, ay: 66, bx: 368, by: 98, r: 13, color: "#2FAAF5", blur: 5 },
      { bone: "arm", k: "e", cx: 345, cy: 115, rx: 5, ry: 6.5, color: "#F5559E", blur: 3 },
      { bone: "head", ...head(353, 59.1, -15), color: "#FF4FD0", blur: 3 },
    ],
    pose: (b) => ({
      bones: {
        root: { x: 4 * sin(PI * b), y: 1.5 * dip(b), r: 5 * sin(PI * b) },
        torso: { r: -8 * sin(PI * b) },
        head: { r: 7 * sin(2 * PI * b) },
        arm: { r: -12 * sin(2 * PI * b) },
      },
    }),
  };
})();

/* 04 · green head, yellow sweater, blue jeans, red-orange shoes, mid stride */
const strut: Figure = (() => {
  const hipL: Pt = [507, 105], kneeL: Pt = [496, 133], ankL: Pt = [488, 157];
  const hipR: Pt = [520, 105], kneeR: Pt = [530, 135], ankR: Pt = [536, 165];
  const blue = "#08B0F5";
  return {
    id: "strut",
    ground: 177,
    bones: [
      { id: "root", parent: null, px: 514, py: 102 },
      { id: "torso", parent: "root", px: 514, py: 100 },
      { id: "head", parent: "torso", px: 506, py: 57 },
      { id: "armF", parent: "torso", px: 505, py: 66 },
      { id: "armB", parent: "torso", px: 528, py: 66 },
      ...legBones("L", hipL, kneeL, ankL),
      ...legBones("R", hipR, kneeR, ankR),
    ],
    legs: [leg("L", hipL, kneeL, ankL, 1), leg("R", hipR, kneeR, ankR, 1)],
    parts: [
      { bone: "root", k: "e", cx: 514, cy: 104, rx: 15, ry: 8, color: blue, blur: 4 },
      { bone: "thighR", k: "c", ax: 520, ay: 105, bx: 530, by: 135, r: 9, color: blue, blur: 4 },
      { bone: "shinR", k: "c", ax: 530, ay: 135, bx: 536, by: 165, r: 8.5, color: blue, blur: 4 },
      { bone: "thighL", k: "c", ax: 507, ay: 105, bx: 496, by: 133, r: 9, color: blue, blur: 4 },
      { bone: "shinL", k: "c", ax: 496, ay: 133, bx: 488, by: 157, r: 8.5, color: blue, blur: 4 },
      { bone: "footL", k: "e", cx: 485, cy: 163, rx: 9, ry: 4.5, rot: 38, color: "#C42A00", blur: 1.8, grain: true, spray: 3 },
      { bone: "footR", k: "e", cx: 531, cy: 173, rx: 11, ry: 5, rot: 2, color: "#C42A00", blur: 1.8, grain: true, spray: 3 },
      { bone: "armB", k: "e", cx: 533, cy: 95, rx: 4.5, ry: 7, rot: -20, color: "#2ED62E", blur: 2 },
      { bone: "torso", k: "e", cx: 520, cy: 77, rx: 28, ry: 22, color: "#FFF500", blur: 4 },
      { bone: "armF", k: "c", ax: 505, ay: 72, bx: 486, by: 86, r: 10, color: "#FFF500", blur: 4 },
      { bone: "armF", k: "e", cx: 477, cy: 87, rx: 5, ry: 4.5, color: "#2ED62E", blur: 2.2 },
      { bone: "head", ...head(505, 58.4, 20), color: "#10D515", blur: 2.6 },
    ],
    pose: (b) => ({
      bones: {
        root: { x: 2 * sin(PI * b), y: 2 * dip(b) },
        torso: { r: 3 * sin(PI * b) },
        head: { r: 5 * sin(2 * PI * b + 0.5) },
        armF: { r: 18 * sin(PI * b) },
        armB: { r: -14 * sin(PI * b) },
      },
      feet: {
        L: { x: -2 * lift(b), y: -6 * lift(b), r: -10 * lift(b) },
        R: { y: -5 * lift(b, 1), r: 8 * lift(b, 1) },
      },
    }),
  };
})();

/* 05 · open black jacket over a white shirt, blue head and hands, green trousers.
   On the cover the white shirt vanishes into the paper and it reads as "i7", so
   the jacket is joined across the shoulders and the head sits over the collar:
   one arm hangs with its hand at the hip, the other is up, waving. */
const roof: Figure = (() => {
  const hipL: Pt = [640, 108], kneeL: Pt = [634, 135], ankL: Pt = [630, 159];
  const hipR: Pt = [659, 108], kneeR: Pt = [662, 135], ankR: Pt = [665, 160];
  const green = "#45F27E", ink = "#0A121A", blue = "#1E9AD8";
  return {
    id: "roof",
    ground: 171,
    bones: [
      { id: "root", parent: null, px: 650, py: 106 },
      { id: "torso", parent: "root", px: 650, py: 104 },
      { id: "head", parent: "torso", px: 649, py: 60 },
      { id: "armL", parent: "torso", px: 634, py: 68 },
      { id: "armR", parent: "torso", px: 663, py: 66 },
      { id: "foreR", parent: "armR", px: 676, py: 56 },
      ...legBones("L", hipL, kneeL, ankL),
      ...legBones("R", hipR, kneeR, ankR),
    ],
    legs: [leg("L", hipL, kneeL, ankL, 1), leg("R", hipR, kneeR, ankR, -1)],
    parts: [
      { bone: "root", k: "e", cx: 650, cy: 108, rx: 19, ry: 8, color: green, blur: 4 },
      { bone: "thighL", k: "c", ax: 640, ay: 108, bx: 634, by: 135, r: 9.5, color: green, blur: 4 },
      { bone: "shinL", k: "c", ax: 634, ay: 135, bx: 630, by: 159, r: 9, color: green, blur: 4 },
      { bone: "thighR", k: "c", ax: 659, ay: 108, bx: 662, by: 135, r: 9.5, color: green, blur: 4 },
      { bone: "shinR", k: "c", ax: 662, ay: 135, bx: 665, by: 160, r: 9, color: green, blur: 4 },
      { bone: "footL", k: "e", cx: 629, cy: 164, rx: 10.5, ry: 3.8, rot: 6, color: ink, blur: 1.8 },
      { bone: "footR", k: "e", cx: 665, cy: 167, rx: 9, ry: 4.2, rot: 18, color: ink, blur: 1.8 },
      /* the jacket: two open sides joined across the shoulders */
      { bone: "torso", k: "c", ax: 662, ay: 68, bx: 663, by: 100, r: 5, color: ink, blur: 2.2 },
      { bone: "torso", k: "c", ax: 635, ay: 66, bx: 662, by: 66, r: 5.5, color: ink, blur: 2.2 },
      /* the hanging arm, hand at the hip */
      { bone: "armL", k: "c", ax: 634, ay: 68, bx: 630, by: 101, r: 5.5, color: ink, blur: 2.2 },
      { bone: "armL", k: "e", cx: 627, cy: 109, rx: 5, ry: 7, color: blue, blur: 2.5 },
      /* the raised arm, waving */
      { bone: "armR", k: "c", ax: 663, ay: 66, bx: 676, by: 56, r: 5.5, color: ink, blur: 2.2 },
      { bone: "foreR", k: "c", ax: 676, ay: 56, bx: 671, by: 40, r: 5, color: ink, blur: 2.2 },
      { bone: "foreR", k: "e", cx: 669, cy: 33, rx: 5, ry: 6.5, color: blue, blur: 2.5 },
      { bone: "head", ...head(649, 60.5), color: blue, blur: 2.5 },
    ],
    pose: (b) => ({
      bones: {
        root: { x: 1.5 * sin(PI * b), y: 3 * dip(b) },
        torso: { r: 2 * sin(PI * b) },
        head: { r: 6 * sin(2 * PI * b + 0.4) },
        armL: { r: 8 * sin(PI * b) },
        armR: { r: -10 * sin(PI * b) },
        foreR: { r: 22 * sin(2 * PI * b) },
      },
    }),
  };
})();

export const FIGURES: Figure[] = [red, jacket, spray, strut, roof];
