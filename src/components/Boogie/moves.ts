/*
  BOOGIE MOVES
  ------------
  The second gear on the dance scale. Each dancer has one move, entered one by
  one, built from how the move is really done:

  01 red     headspin: crouch, hands and head to the floor (the tripod), hips
             stack over the head with the knees tucked, legs open into a wide
             V, then the body turns as one piece on the head, hands tapping.
  02 jacket  the worm: down into a push-up, lie flat, and a wave rolls from
             the chest through the hips to the feet, on the beat.
  03 spray   two jumps, then a dab on three, mirrored every time round.
  04 strut   the disco point: up and out on one, down across on two, hips
             the other way, four counts a hand.
  05 roof    applejacks: knees thrown together side to side on every beat,
             heel and toe, hips and arms against the knees.

  Each pose(b, e) gets the shared beat b and e, the beats since this dancer
  started the move, so the entry plays out like a real body would do it
  (weight down first, then over) instead of a straight blend.
*/

import type { Move, Pose } from "./rig";

const { sin, cos, PI, min, max } = Math;
const clamp01 = (v: number) => min(1, max(0, v));
/** 0 before a, 1 after b, an S-curve between: bodies ease in and out of every shift */
const smooth = (e: number, a: number, b: number) => {
  const t = clamp01((e - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, w: number) => a + (b - a) * w;
const rad = (d: number) => (d * PI) / 180;

/* ---------- 01 · red: headspin ---------- */
const HS = {
  pivot: [70, 110] as const, /* the hips, the root pivot */
  neck: [0, -4] as const, /* the torso pivot, from the hips */
  head: [7, -57.6] as const, /* head centre from the torso pivot at rest */
  floorHead: [112, 173.5] as const, /* head centre resting on the floor (its crown on y 182) */
  rate: 0.8, /* turns per beat once spinning: a real headspin runs one to two turns a second */
};
const rot = (x: number, y: number, deg: number): [number, number] => {
  const t = rad(deg);
  return [x * cos(t) - y * sin(t), x * sin(t) + y * cos(t)];
};
/** where the head is with the body turned theta and folded tau at the waist, before any shift */
function headAt(theta: number, tau: number): [number, number] {
  const [fx, fy] = rot(HS.head[0], HS.head[1], tau);
  const [x, y] = rot(HS.neck[0] + fx, HS.neck[1] + fy, theta);
  return [HS.pivot[0] + x, HS.pivot[1] + y];
}
function headspin(_b: number, e: number): Pose {
  const crouch = smooth(e, 0, 0.9); /* knees bend, hips drop */
  const fold = smooth(e, 0.1, 1.2); /* fold at the waist, hands and head go down: the tripod */
  const anchor = smooth(e, 0.7, 1.25); /* once the head touches, it stays on its spot */
  const tip = smooth(e, 1.2, 2.6); /* hips stack up and over the head */
  const ride = smooth(e, 1.3, 2.1); /* feet leave the floor and travel with the body */
  const open = smooth(e, 2.0, 3.0); /* legs open into the V */
  const tuck = sin(PI * smooth(e, 1.3, 2.6)); /* knees fold in going over, out again after */

  const theta = 180 * tip;
  const tau = 120 * fold * (1 - tip); /* the waist unfolds as the legs go up */
  const [hx, hy] = headAt(theta, tau);
  const x = mix(0, HS.floorHead[0] - hx, anchor);
  const y = mix(38 * crouch * (1 - tip), HS.floorHead[1] - hy, anchor);

  /* the spin winds up slowly then holds its speed */
  const s = max(0, e - 2.8);
  const phi = 2 * PI * HS.rate * (s < 1 ? (s * s) / 2 : s - 0.5);
  const spinning = smooth(e, 2.8, 3.4);
  /* the body is round, so a turn shows in the V of the legs passing through itself */
  const vee = mix(1, cos(phi), spinning);
  /* hands tap the floor twice a turn to keep the spin going */
  const tap = spinning * max(0, sin(2 * phi)) ** 3;
  const reach = smooth(e, 0.2, 1.1);

  return {
    bones: {
      root: { r: theta, x, y },
      torso: { r: tau },
      armA: { r: mix(0, -105, reach) + 25 * tap },
      armB: { r: mix(0, -150, reach) - 20 * tap },
    },
    feet: {
      /* body space once riding: tucked to the hips going over, then a V that turns */
      L: { x: -30 * open * vee, y: mix(0, -34 * tuck, ride) - 4 * open },
      R: { x: 18 * open * vee, y: mix(0, -10 * tuck, ride) - 2 * open },
    },
    follow: ride,
    spin: { c: mix(1, 0.9 + 0.1 * cos(2 * phi), spinning), axis: HS.floorHead[0] },
  };
}

/* ---------- 02 · jacket: the worm ----------
   Down into a push-up, lie flat, then the wave: the chest presses up, drops
   as the hips rise, the hips drop as the knees and feet lift, and it rolls
   again from the chest. Head first, so the wave runs head to toes. */
const WORM = {
  lieX: -3, /* hips shift so the lying body sits centred in its slot */
  lieY: 60, /* hips down onto the floor line (body centre just above y 172) */
};
/** a wave crest that passes once per two beats: 0 at rest, 1 at the top */
const crest = (x: number) => max(0, sin(x)) ** 2;
function worm(b: number, e: number): Pose {
  const crouch = smooth(e, 0, 0.9); /* squat, hands reach for the floor in front */
  const down = smooth(e, 0.8, 2.0); /* walk the body out into a push-up and lower it */
  const ride = smooth(e, 0.9, 1.7); /* the feet leave their spot and line up behind */
  const wave = smooth(e, 2.0, 3.0); /* the wave starts small and grows */

  /* the wave, on the beat: head, then hips, then knees, then feet */
  const psi = PI * b;
  const chest = 22 * wave * crest(psi);
  const hips = 20 * wave * crest(psi - 1.0);
  const feet = 8 * wave * crest(psi - 2.7);

  const torsoTilt = (Math.atan2(chest - hips, 58) * 180) / PI;
  return {
    bones: {
      root: {
        r: mix(30 * crouch, 90, down),
        x: mix(0, WORM.lieX + 3 * wave * crest(psi - 1.0), down),
        y: mix(24 * crouch, WORM.lieY - hips, down),
      },
      torso: { r: -torsoTilt },
      head: { r: -12 * wave * crest(psi + 0.3) },
      /* hands reach for the floor going down, then lie flat by the chest and push it up on each wave */
      armL: { r: mix(0, -70, sin(PI * smooth(e, 0.3, 2.0))) + 14 * smooth(e, 1.4, 2.0) + 10 * wave * crest(psi) },
      foreL: { r: mix(0, 30, smooth(e, 0.3, 2.0)) },
      armR: { r: mix(0, -80, sin(PI * smooth(e, 0.3, 2.0))) + 14 * smooth(e, 1.4, 2.0) + 10 * wave * crest(psi) },
    },
    feet: {
      /* body space once lying: toes pressed in behind, lifting as the wave reaches them */
      L: { x: -(feet - hips), y: -6 * wave * crest(psi - 1.9) + 2, k: -1 },
      R: { x: -(feet - hips) + 1, y: -6 * wave * crest(psi - 2.0) + 2, k: -1 },
    },
    follow: ride,
  };
}

/* ---------- 03 · spray: jump, jump, dab ----------
   Four beats: two jumps (sink, spring, float, land soft), then the dab hits on
   three: the head drops into the crook of one elbow, the other arm shoots up
   and out on the diagonal, held, then let go. Each dab goes the other way. */
const air = (u: number) => {
  /* one jump inside a beat: sink, take off at .25, land at .8, absorb */
  const sink = 7 * sin(PI * clamp01(u / 0.25));
  const fly = u > 0.25 && u < 0.8 ? 4 * ((u - 0.25) / 0.55) * (1 - (u - 0.25) / 0.55) : 0;
  const land = 6 * sin(PI * clamp01((u - 0.8) / 0.2));
  return { dip: u < 0.25 ? sink : land, up: 26 * fly };
};
function jumpDab(_b: number, e: number): Pose {
  const loop = ((e % 4) + 4) % 4;
  const side = Math.floor(e / 4) % 2 ? -1 : 1;
  const jumping = loop < 2 ? air(loop % 1) : { dip: 0, up: 0 };
  /* the dab snaps in fast, holds, and lets go just before the next jump */
  const d = smooth(loop, 2.0, 2.15) * (1 - smooth(loop, 3.55, 3.95));
  /* arms swing up a little on each take off */
  const swing = jumping.up / 26;
  const ext = side > 0 ? { x: -27, y: -77 } : { x: 2, y: -57 }; /* hand 1: thrown up-left, or bent at the face */
  const ext2 = side > 0 ? { x: 4, y: -32 } : { x: 34, y: -50 }; /* hand 2: bent at the face, or thrown up-right */
  return {
    bones: {
      root: { y: jumping.dip - jumping.up + 3 * d },
      torso: { r: 8 * side * d },
      head: { r: 28 * side * d, y: 4 * d },
      arm: { x: ext.x * d - 3 * swing, y: ext.y * d - 12 * swing },
      arm2: { x: ext2.x * d, y: ext2.y * d - 6 * swing },
    },
    feet: {
      /* feet leave the floor with the body, toes pointing a little in the air */
      L: { y: -jumping.up + 2 * swing, r: -8 * swing },
      R: { y: -jumping.up + 2 * swing, r: 8 * swing },
    },
  };
}

/* ---------- 04 · strut: the disco point ----------
   The Travolta. One finger up and out to the sky on one count, swept down
   across the body to the opposite hip on the next. Each hit snaps in fast and
   holds; the hips push the other way, the knee on the light side bends in,
   the head follows the finger, and the free hand sits on the hip. Four counts
   on the right hand, four on the left. */
const snapOut = (t: number) => 1 - (1 - clamp01(t)) ** 3;
function disco(_b: number, e: number): Pose {
  const count = Math.max(0, e);
  const k = Math.floor(count);
  const right = Math.floor(k / 4) % 2 === 0;
  /* 1 = pointing up, -1 = pointing down across; each hit lands in the first fifth of the beat */
  const at = (n: number) => (n < 0 ? 0 : n % 2 === 0 ? 1 : -1);
  const hit = snapOut((count - k) / 0.2);
  const p = mix(at(k - 1), at(k), hit);
  const swapping = Math.floor((k - 1) / 4) % 2 === 0 !== right && k > 0;
  /* when the hands swap, the old one returns to the hip as the new one hits */
  const prevSide = swapping ? 1 - hit : 0;
  const on = smooth(e, 0, 0.6);
  const up = Math.max(0, p), down = Math.max(0, -p);

  /* right hand (the floating hand at the back): up and out, or down across to the left hip */
  const rWeight = (right ? 1 : prevSide) * on;
  const rx = rWeight * (42 * up - 55 * down) - (right ? 0 : 5 * (1 - prevSide));
  const ry = rWeight * (-80 * up + 45 * down) + (right ? 0 : 5 * (1 - prevSide));
  /* left hand (the sleeve at the front): swings up and out to the left, or down across to the right */
  const lWeight = (right ? prevSide : 1) * on;
  const lr = right ? -53 * on * (1 - prevSide) + lWeight * (82 * up - 93 * down) : lWeight * (82 * up - 93 * down);

  return {
    bones: {
      root: { x: -5 * p * on, y: 2 * on * (1 - Math.abs(p)) + 2 * on },
      torso: { r: (right ? 6 : -6) * p * on },
      head: { r: (right ? 12 : -12) * up * on - (right ? 10 : -10) * down * on },
      armB: { x: rx, y: ry },
      armF: { r: lr, x: lWeight * (-10 * up + 24 * down), y: lWeight * (-10 * up + 34 * down) },
    },
    feet: {
      /* the knee on the unweighted side bends in and its heel lifts */
      L: { y: -3 * Math.max(0, p) * on, r: -6 * Math.max(0, p) * on },
      R: { y: -3 * Math.max(0, -p) * on, r: 6 * Math.max(0, -p) * on },
    },
  };
}

/* ---------- 05 · roof: applejacks ----------
   The Lindy and Charleston applejack: weight rocks from the ball of one foot
   to the heel of the other, and the knees are thrown together to one side on
   every beat, then the other, exaggerated so they read. The hips lean against
   the knees, the legs pass through straight between beats, and the arms swing
   against the knees. The waving arm comes down first. */
function applejack(_b: number, e: number): Pose {
  const on = smooth(e, 0, 1);
  const knees = smooth(e, 0.5, 1.5);
  /* +1: knees out to the left on the beat, -1: to the right on the next */
  const c = cos(PI * Math.max(0, e));
  const sd = Math.sign(c) * Math.abs(c) ** 0.6 * knees;
  const drop = 10 * Math.abs(sd);
  return {
    bones: {
      root: { x: -4 * sd, y: drop + 2 * knees },
      torso: { r: -3 * sd },
      head: { r: 6 * sd },
      /* the raised arm comes down to hang, then both swing against the knees */
      armR: { r: mix(0, 117, on) - 22 * sd },
      foreR: { r: mix(0, 75, on) - 10 * sd },
      armL: { r: -18 * sd },
    },
    feet: {
      /* heel and toe: the foot on the knee side rocks onto its heel, the other onto its ball */
      L: { k: sd || 1, r: -14 * sd, y: -2 * Math.max(0, -sd) },
      R: { k: sd || -1, r: -14 * sd, y: -2 * Math.max(0, sd) },
    },
  };
}

export const MOVES: Record<string, Move> = {
  red: { name: "Headspin", pose: headspin },
  jacket: { name: "The worm", pose: worm },
  spray: { name: "Jump and dab", pose: jumpDab },
  strut: { name: "Disco point", pose: disco },
  roof: { name: "Applejacks", pose: applejack },
};

/** beats between one dancer starting and the next */
export const STAGGER = 2;
/** beats to blend from the groove into a move, and back out */
export const BLEND_IN = 1;
export const BLEND_OUT = 2;
