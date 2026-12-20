export type ExperimentEntry = {
  slug: string;
  title: string;
  blurb: string;
  /** how you are meant to touch it, shown as chips on the card */
  interactions: string[];
  /** rough weight so the grid can warn about the heavy WebGL ones */
  weight: "light" | "heavy";
};

/**
 * Every route under /experiments, in the order they were built. Kept as plain
 * data so the sandbox grid stays a dumb renderer and new experiments only need
 * one line here.
 */
export const EXPERIMENTS: ExperimentEntry[] = [
  {
    slug: "sepia-skyline",
    title: "Sepia skyline",
    blurb:
      "Midtown at night from across the river, in soft molecule dots, every bright light a crafted lens disc. Light sets how brightly the city burns, Volume how loud it plays. Click once and New York plays underneath: the hum, traffic, horns and the odd ambulance across the water, footsteps on your side. The line below keeps New York time.",
    interactions: ["light slider", "volume slider", "click for sound"],
    weight: "heavy",
  },
  {
    slug: "sun-through-leaves",
    title: "Sun through leaves",
    blurb:
      "Looking up into the sun through a backlit maple canopy, in soft molecule dots, every glint throwing a six-ray star. Light sets the sun, Wind moves the leaves. Push the light up and a passing thought types out under the image, one at a time.",
    interactions: ["light slider", "wind slider", "turn up the light"],
    weight: "heavy",
  },
  {
    slug: "open-hydrant",
    title: "Open hydrant",
    blurb:
      "NYC summer, circa 2026. Kids run through the spray of an open fire hydrant on a brick row-house street, painted in a shader and rebuilt in soft molecule dots. Turn the water up and the jet follows its physics: it leaves faster, arcs higher, breaks from a glassy rope into mist, and a rainbow feathers in over the spray. Light sets the sun.",
    interactions: ["water slider", "light slider", "watch the rainbow"],
    weight: "heavy",
  },
  {
    slug: "quiet-afternoon",
    title: "Quiet afternoon",
    blurb:
      "A sleeper under a pink duvet on a quiet afternoon, in soft molecule dots, bokeh and grain. One band of sun comes in from the left window; the Wind slider rustles the leaves, sheers and light. When the sun reaches the sleeper's face, a sleepy line types out, one at a time.",
    interactions: ["light slider", "wind slider", "let her sleep"],
    weight: "heavy",
  },
  {
    slug: "affirmations/experience",
    title: "Affirmations 2027",
    blurb:
      "An affirmation of the day. A riso stipple montage falls through its scenes, then asks what you are in search of. Press, every dot falls away, and a fortune cookie holds your affirmation on a folded note. Again shuffles a new one.",
    interactions: ["press", "crack the cookie", "again"],
    weight: "heavy",
  },
  {
    slug: "glass-compass",
    title: "Glass compass",
    blurb:
      "A compass icon as a piece of antique pressed glass, in WebGL. Every quatrefoil, rosette, stud and pill was measured off a photograph and pressed into one sage-green slab, so the colour comes from how thick the glass is and light bends through each ridge. A warm late-afternoon sun drifts across it. Hover and the ruby and silver hands turn like a clock while the sun circles and sinks, throwing long shadows round every motif without moving a thing; let go and the hands glide home and snap into place.",
    interactions: ["hover", "let go", "watch the light"],
    weight: "heavy",
  },
  {
    slug: "boxing",
    title: "Boxing",
    blurb:
      "The boxing GIF in code. Two fighters made only of clothes, wide trousers, a knit band or a shirt and tie, shoes, and two fists that float where hands would be, hinged like paper puppets: hips bob, feet shuffle, one jabs and the other rocks back. Seen on white through the Out of Office footer's glass: a purple backing silhouette drawn in the same instant, a warm bloom, two colour plates that never quite agree, and a floor that reflects them. Click to throw a punch.",
    interactions: ["click to punch", "watch the floor"],
    weight: "light",
  },
  {
    slug: "out-of-office",
    title: "Out of Office",
    blurb:
      "A footer for a social app about never being off work. Six of the same man cross it with a briefcase, each trailing his own echo, and nobody slides: hip, knee and ankle follow published gait-lab curves, the planted foot is held still in the world and the body moves by whatever the leg demands. The case is a pendulum on the wrist. Whoever leaves on the right rejoins at the back. Three colourways in the bottom row.",
    interactions: ["pick a colourway", "watch the edges"],
    weight: "light",
  },
  {
    slug: "billiards",
    title: "Billiards",
    blurb:
      "A snooker table you actually play. The balls are a real rigid-body simulation rather than tweened positions, so cushions and collisions behave the way the felt would, and the cue draws its aim line from wherever you pull back to.",
    interactions: ["drag to aim", "pull back for power", "release to strike"],
    weight: "heavy",
  },
  {
    slug: "tin-toggle",
    title: "Tin toggle",
    blurb:
      "A switch whose knob is struck metal with an engraved face. The light is fixed, so the shadow falls to whichever side the thumb is not on, and the surface planishes and tarnishes under its own controls. Every part of it is shaded rather than drawn, which is why the engraving stays lit correctly as the knob travels.",
    interactions: ["drag or click", "arrow keys", "sliders"],
    weight: "heavy",
  },
  {
    slug: "bubbles",
    title: "Bubbles",
    blurb:
      "Soap film in a shader. The colour is thin-film interference, so the bands come from the film's thickness cancelling some wavelengths and reinforcing others, and they drift as the film thins and drains under its own weight.",
    interactions: ["move pointer", "watch it drain"],
    weight: "heavy",
  },
  {
    slug: "pear",
    title: "Pear",
    blurb:
      "A watercolour pear lying on white, repainted twelve times a second so its edges and bruises keep the boil of a hand-painted loop. Ants come and go only from under its rim: each slides out small and wriggling, roams around the fruit without ever crossing it, and slips back under when it is done. Touch the pear and it rustles on a spring and a random handful more come pouring out; leave and they all head for the edge and go home.",
    interactions: ["hover the pear", "move across it", "leave and watch them go"],
    weight: "light",
  },
  {
    slug: "soft",
    title: "Soft",
    blurb:
      "The word SOFT set in metaballs. Each letter is a held cluster of discs recovered from a type reference frame by frame, poured into the next on a 0.96s beat and printed through a dither on a fixed plate. Drag across it and your own discs melt into the word.",
    interactions: ["drag to pour", "sliders"],
    weight: "heavy",
  },
  {
    slug: "mahjong",
    title: "Mahjong run",
    blurb:
      "The footer from the old site. Nine tiles stand on a floor as matter.js bodies driving the DOM. Click one and the line goes down like dominoes, each tile caught mid-fall by the next so the row settles into a leaning fan; wait, and they stand back up right to left.",
    interactions: ["click a tile", "wait for the stand-up"],
    weight: "light",
  },
  {
    slug: "rain-umbrella",
    title: "Rain umbrella",
    blurb:
      "The word RAIN falls with gravity, hits the umbrella canopy, tilts off it and pools on the floor.",
    interactions: ["watch only"],
    weight: "light",
  },
  {
    slug: "bagel-builder",
    title: "Bagel builder",
    blurb:
      "Dithered build-your-bagel cycler. The stack splits on hover and each layer cycles on its own.",
    interactions: ["hover to split", "click a layer", "custom cursor"],
    weight: "light",
  },
  {
    slug: "ascii-gallop",
    title: "ASCII gallop",
    blurb:
      "Muybridge horse stride redrawn as a riso ascii plate, recoloured every frame.",
    interactions: ["pointer trail", "click", "scroll wheel"],
    weight: "light",
  },
  {
    slug: "tilt-card",
    title: "Tilt card",
    blurb:
      "Holographic travel-license card that tilts and throws glare under the pointer.",
    interactions: ["hover to tilt", "glare tracking"],
    weight: "light",
  },
  {
    slug: "go-dancing-rainbow",
    title: "Go dancing / thermal",
    blurb: "Same visual on the thermal palette, stripped of the lockup.",
    interactions: ["drag to push dye"],
    weight: "heavy",
  },
  {
    slug: "skier-slope",
    title: "Skier slope",
    blurb: "Motion-value skier run with tunable controls.",
    interactions: ["sliders", "buttons"],
    weight: "light",
  },
];
