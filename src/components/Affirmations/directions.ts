/** the five directions, plain data so server pages can read it */
export type Direction = { n: 1 | 2 | 3 | 4 | 5; name: string; idea: string };

export const DIRECTIONS: Direction[] = [
  { n: 1, name: "Cookie", idea: "Crack a baked fortune cookie, pull the slip, it unrolls." },
  { n: 2, name: "Fortune teller", idea: "Pinch the folded square three times, lift a flap, pull out the crumpled note." },
  { n: 3, name: "Folded note", idea: "A note folded three times. Each tap opens one fold." },
  { n: 4, name: "Crumple", idea: "A balled-up page. Drag to smooth it flat." },
  { n: 5, name: "Dots", idea: "A still seed of dots. Hold, and they gather into the day." },
];
