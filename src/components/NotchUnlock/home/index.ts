// Six ways to show the six aura orbs (the sixth, Cover, shows the clear orb) on the vibe check's first screen.
// Each replaces the plain headline and fades out when the notch is held.

import type { ComponentType } from "react";
import Constellation from "./Constellation";
import Cover from "./Cover";
import { coverLayout } from "./cover-layout";
import Editorial from "./Editorial";
import Marbles from "./Marbles";
import Poster from "./Poster";
import Ring from "./Ring";

export type HomeProps = {
  show: boolean;
  /** stage size, and the spot the lens will take */
  w: number;
  h: number;
  cx: number;
  cy: number;
};

export const HOMES: {
  n: number;
  name: string;
  idea: string;
  ref: string;
  Home: ComponentType<HomeProps>;
  /** the home carries its own "press and hold" line, so the page hint hides */
  ownsHint?: boolean;
  /** the home sets where the lens and the aura orb sit, and the result is set
   *  in its poster type under that same orb */
  layout?: typeof coverLayout;
}[] = [
  {
    n: 1,
    name: "Poster",
    idea: "One big orb over the headline, a click-through deck: press the orb or the arrows and it dips into the next aura.",
    ref: "Cosmos: the “Orb.” poster",
    Home: Poster,
  },
  {
    n: 2,
    name: "Ring",
    idea: "The six ride a tilted ring around the headline, nearer ones bigger. Drag to spin, hover one to stop and read it.",
    ref: "Cosmos: a ring of mixed-size orbs around a centre",
    Home: Ring,
  },
  {
    n: 3,
    name: "Index",
    idea: "An editorial list of the six names in thin type. Hover a name and its orb floats beside the pointer.",
    ref: "Cosmos: editorial hover-reveal lists",
    Home: Editorial,
  },
  {
    n: 4,
    name: "Constellation",
    idea: "The six float around the headline, joined by hairlines, each named. Pull one out and it springs home.",
    ref: "Cosmos: Orbits of Emotions",
    Home: Constellation,
  },
  {
    n: 5,
    name: "Marbles",
    idea: "The six drip out of the notch, bounce and pile up at the foot of the page. Pick one up and fling it.",
    ref: "The notch drip, as marbles",
    Home: Marbles,
  },
  {
    n: 6,
    name: "Cover",
    idea: "The clear orb, before anyone fills it with colour, over \u201cOrb.\u201d in a condensed serif, a recreation of the poster.",
    ref: "Cosmos: the \u201cOrb.\u201d poster by @oversettext",
    Home: Cover,
    ownsHint: true,
    layout: coverLayout,
  },
];

export type HomeNumber = 1 | 2 | 3 | 4 | 5 | 6;
