// The six auras, the stippled swirl orb from the aura orbs lab (labs/aura-orbs,
// orb 4) in six palettes. The face picks one by two reads: face shape (rounder or
// longer) and mood (happy, calm or sad). The first live read is kept forever.

export type Palette = Record<
  "VOID" | "NIGHT" | "NAVY" | "INDIGO" | "WINE" | "BERRY" | "CERISE" | "ROSE" | "ORCHID" | "PEACH" | "APRICOT" | "BLUSH" | "SAGE" | "LAVENDER",
  string
>;

export type Mood = "happy" | "calm" | "sad";

export type Aura = {
  n: number;
  name: string;
  line: string;
  shape: "round" | "long";
  mood: Mood;
  /** her three sliders, left end and right end; the right end is the aura's side */
  sliders: [string, string][];
  palette: Palette;
};

// push a sampled colour toward black, for the dark ground of a colourway
const shade = (h: string, k: number) =>
  "#" + [1, 3, 5].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, "0")).join("");

// Her six auras (2026-12-16), names and lines in her words. Each orb is the
// stippled swirl in one of the lab colourways she liked, mixed gradients with
// complementary accents, its named colour leading; every hex is sampled
// from her Cosmos references in the aura orbs lab (Askew light leak, CC Studio,
// ojovivo, Mascaro), the darks are those colours pushed toward black.
export const AURAS: Aura[] = [
  {
    n: 1,
    name: "Red, determined",
    line: "You have a lot of energy. Mostly directed at getting your way.",
    shape: "long",
    mood: "sad",
    sliders: [["patient", "impatient"], ["easygoing", "competitive"], ["takes advice", "gives it"]],
    palette: {
      // ojovivo ember ring, lab colourway 4: red leads, pink, plum, grey blue
      VOID: shade("#68255b", 0.9), NIGHT: shade("#68255b", 0.7), NAVY: shade("#68255b", 0.35),
      INDIGO: "#49389f", WINE: "#ef1c09", BERRY: "#68255b", CERISE: "#f34611",
      ROSE: "#ef1c09", ORCHID: "#e73c78", PEACH: "#fd978f", APRICOT: "#fd978f",
      BLUSH: "#f18dcd", SAGE: "#7e94bd", LAVENDER: "#49389f",
    },
  },
  {
    n: 2,
    name: "Orange, adventurous",
    line: "You\u2019re very open to new experiences. Especially when you should be working.",
    shape: "long",
    mood: "happy",
    sliders: [["cautious", "spontaneous"], ["routine", "novelty"], ["has a plan", "figures it out"]],
    palette: {
      // Askew light leak and CC Studio: orange and rust lead the ring and lobes,
      // yellow lights them, violet, blue and mint stay as small cool accents
      VOID: shade("#341e16", 0.6), NIGHT: "#332019", NAVY: shade("#90301d", 0.45), INDIGO: "#516fb3",
      WINE: "#ce5330", BERRY: shade("#90301d", 0.2), CERISE: "#fa5a08",
      ROSE: "#f78329", ORCHID: "#f3c94f", PEACH: "#f78329", APRICOT: "#f2ba3f",
      BLUSH: "#efbf70", SAGE: "#d0eac7", LAVENDER: "#8f7cb9",
    },
  },
  {
    n: 3,
    name: "Yellow, optimistic",
    line: "You have a remarkable ability to assume things will work out.",
    shape: "round",
    mood: "happy",
    sliders: [["skeptical", "trusting"], ["reserved", "expressive"], ["realistic", "it’ll be fine"]],
    palette: {
      // Askew light leak: yellow and amber lead the ring and lobes, pale cream
      // lights them, violet (its complement), mint and blue stay as small accents
      VOID: shade("#341e16", 0.6), NIGHT: "#332019", NAVY: shade("#c29f1f", 0.5), INDIGO: "#8f7cb9",
      WINE: "#f2ba3f", BERRY: shade("#c29f1f", 0.25), CERISE: "#f3c94f",
      ROSE: "#f2ba3f", ORCHID: "#f4d264", PEACH: "#f3c94f", APRICOT: "#eee9af",
      BLUSH: "#eee9af", SAGE: "#d0eac7", LAVENDER: "#bd85b3",
    },
  },
  {
    n: 4,
    name: "Green, grounded",
    line: "You\u2019ve been spending more time outside. It shows.",
    shape: "long",
    mood: "calm",
    sliders: [["restless", "content"], ["reactive", "composed"], ["chronically online", "touches grass"]],
    palette: {
      // ojovivo spectrum: green, teal and lime lead the ring and lobes, mint
      // lights them, blue and violet stay small, an orange spark in the specks
      VOID: shade("#3fa68f", 0.85), NIGHT: shade("#3fa68f", 0.62), NAVY: shade("#3fa68f", 0.45), INDIGO: "#1e8bc2",
      WINE: "#3fa68f", BERRY: shade("#3fa68f", 0.3), CERISE: "#71b76f",
      ROSE: "#4ca99e", ORCHID: "#71b76f", PEACH: "#a2bb31", APRICOT: "#ea4404",
      BLUSH: "#d0eac7", SAGE: "#9db942", LAVENDER: "#a079b5",
    },
  },
  {
    n: 5,
    name: "Blue, intuitive",
    line: "You can read a room. Occasionally, you read too much into it.",
    shape: "round",
    mood: "sad",
    sliders: [["logical", "intuitive"], ["detached", "sensitive"], ["present", "in your head"]],
    palette: {
      // ojovivo night iris: blues lead the ring and lobes, sky and grey blue
      // light them, pink and green stay as small accents
      VOID: shade("#420b34", 0.8), NIGHT: shade("#1579bb", 0.7), NAVY: shade("#1579bb", 0.45), INDIGO: "#49389f",
      WINE: "#1579bb", BERRY: shade("#1579bb", 0.3), CERISE: "#1e8bc2",
      ROSE: "#1579bb", ORCHID: "#5b81c1", PEACH: "#4eb1cb", APRICOT: "#f18dcd",
      BLUSH: "#c3e6d2", SAGE: "#85bb49", LAVENDER: "#ec71c3",
    },
  },
  {
    n: 6,
    name: "Purple, visionary",
    line: "You have a very rich inner world. You spend quite a bit of time there.",
    shape: "round",
    mood: "calm",
    sliders: [["practical", "imaginative"], ["conventional", "eccentric"], ["on earth", "elsewhere"]],
    palette: {
      // Mascaro, lab colourway 1, the original: wine and indigo lead, peach and orchid
      VOID: "#00020e", NIGHT: "#0b074d", NAVY: "#292981", INDIGO: "#3b247f",
      WINE: "#7e114b", BERRY: "#96367a", CERISE: "#aa2c73", ROSE: "#d34d81",
      ORCHID: "#d77baa", PEACH: "#efac80", APRICOT: "#eaa16f", BLUSH: "#ea9c96",
      SAGE: "#7f8a95", LAVENDER: "#a47bae",
    },
  },
];

/** what the scan saw, averaged over its frames */
export type Reading = {
  /** 0 longer .. 1 rounder */
  round: number;
  /** 0 sad .. 1 happy */
  mood: number;
};

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** face width over height (cheek to cheek, forehead to chin), to 0..1 rounder */
export const roundness = (ratio: number) => clamp01((ratio - 0.74) / 0.16);

/** smile and sadness blendshapes, to 0..1 happier */
export const moodOf = (smile: number, sad: number) => clamp01(0.5 + 0.9 * (smile - sad));

/** where the three sliders sit, 0 left .. 1 right. Read from the same face
 *  read, so a kept aura always shows the same sliders; they lean to the
 *  aura's side (0.55 to 0.95) and vary from face to face */
export function sliderValues(r: Reading): number[] {
  const f = (x: number) => x - Math.floor(x);
  return [
    0.55 + 0.4 * f(r.mood * 7.13 + r.round * 3.71),
    0.55 + 0.4 * f(r.round * 5.29 + r.mood * 2.17 + 0.31),
    0.55 + 0.4 * f((r.mood + r.round) * 4.43 + 0.67),
  ];
}

export function auraFor(r: Reading): Aura {
  const shape = r.round >= 0.5 ? "round" : "long";
  const mood: Mood = r.mood >= 0.66 ? "happy" : r.mood <= 0.42 ? "sad" : "calm";
  return AURAS.find((a) => a.shape === shape && a.mood === mood)!;
}

// the first live read sticks, so a redo always lands on the same aura
const KEY = "vibe-check-aura";

export type Kept = { n: number; reading: Reading; at: number };

export function keptAura(): Kept | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    return v && typeof v.n === "number" ? v : null;
  } catch {
    return null;
  }
}

export function keepAura(k: Kept) {
  try {
    localStorage.setItem(KEY, JSON.stringify(k));
  } catch {
    // private mode: the aura just will not stick
  }
}

export function forgetAura() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing kept
  }
}
