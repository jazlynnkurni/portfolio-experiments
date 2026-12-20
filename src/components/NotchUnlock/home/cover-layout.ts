// The cover's one layout, shared by the cover, the lens and the aura orb, so
// the drip falls exactly onto the clear orb and the aura colour fills that
// same orb. Poster proportions: the word starts where the orb ends, the line
// sits under it, and the whole stack is centred on the page, clear
// of the notch.

import { Instrument_Serif } from "next/font/google";

export const serif = Instrument_Serif({ weight: "400", subsets: ["latin"], display: "swap" });

export function coverLayout(w: number, h: number) {
  const R = Math.round(Math.max(72, Math.min(h * 0.2, w * 0.3)));
  const word = Math.round(R * 0.86);
  const tag = Math.max(15, Math.round(R * 0.1));
  // orb, word and line, top to bottom
  const stack = 2 * R - Math.round(word * 0.12) + Math.round(word * 0.86) + Math.round(tag * 1.9);
  // centred, but never closer than 64px under the notch
  const top = Math.round(Math.max(32 + 64, (h - stack) / 2));
  const orbBottom = top + 2 * R;
  // the box top sits a little above the cap height, so the word kisses the orb
  const wordTop = orbBottom - Math.round(word * 0.12);
  const baseline = wordTop + Math.round(word * 0.86);
  return { R, cy: top + R, word, tag, wordTop, baseline };
}
