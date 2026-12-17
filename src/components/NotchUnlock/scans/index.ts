import FollowDot from "./FollowDot";
import JellyJar from "./JellyJar";
import MoleculeDots from "./MoleculeDots";
import OneLineTrace from "./OneLineTrace";
import SmileUnlock from "./SmileUnlock";
import AuraEngulf from "./AuraEngulf";
import { AuraArc, AuraCrescents, AuraHalo, AuraLeak, AuraPolaroid } from "./AuraLooks";
import AuraPhoto from "./AuraPhoto";
import BreathOnGlass from "./BreathOnGlass";
import CrystalBall from "./CrystalBall";
import Engraving from "./Engraving";
import Topographic from "./Topographic";

export const SCANS = [
  { n: 1, name: "Follow the dot", idea: "Point your nose at the plum dot; the ring blooms into gold petals.", caption: "Follow the dot with your nose", Scan: FollowDot },
  { n: 2, name: "Molecule dots", idea: "Your face arrives as soft dots that drift in from scattered.", caption: "Hold still", Scan: MoleculeDots },
  { n: 3, name: "Smile to unlock", idea: "The lens grins with you. Two blinks with a straight face cancel.", caption: "Smile to unlock", Scan: SmileUnlock },
  { n: 4, name: "One-line trace", idea: "A gold hairline draws your face as one continuous contour.", caption: "Hold still", Scan: OneLineTrace },
  { n: 5, name: "Jelly jar", idea: "Your face sloshes like liquid in a jar. Keep it level to lock on.", caption: "Keep your head level", Scan: JellyJar },
  // the vibe check face scans, none showing the raw camera
  { n: 6, name: "Crystal ball", idea: "Your face seen through the clear glass orb, magnified and bent at the rim.", caption: "Look into the orb", Scan: CrystalBall },
  { n: 7, name: "Aura photo", idea: "Like an instant aura photograph: a soft bright face in a drifting glow of colour.", caption: "Hold still", Scan: AuraPhoto },
  { n: 8, name: "Engraving", idea: "Your face as a line-engraved portrait in ink, printed from the top down.", caption: "Hold still for your portrait", Scan: Engraving },
  { n: 9, name: "Topographic", idea: "Your face as a contour map in thin olive lines, drawn in level by level.", caption: "Hold still", Scan: Topographic },
  { n: 10, name: "Breath on glass", idea: "The lens stays frosted and only clears in a face-shaped patch, like breath on a window.", caption: "Hold still", Scan: BreathOnGlass },
  // her direction from the five: one scan that radiates, then engulfs
  { n: 11, name: "Aura", idea: "Aura colours radiate around your outline, then slowly engulf your figure, following your body and face.", caption: "Hold still", Scan: AuraEngulf },
  // five aura looks from references; you stay in your own colours in all of them
  { n: 12, name: "Aura Polaroid", idea: "An instant aura photograph: saturated colour clouds behind you, a bright bloom on your outline, film grain.", caption: "Hold still", Scan: AuraPolaroid },
  { n: 13, name: "Halo", idea: "One luminous, breathing halo hugging your head and shoulders on white.", caption: "Hold still", Scan: AuraHalo },
  { n: 14, name: "Crescents", idea: "Your favourite orb behind you: two swirled crescents turning, a counter ring and specks spiralling out.", caption: "Hold still", Scan: AuraCrescents },
  { n: 15, name: "Light leak", idea: "Film light-leak bands sliding behind you and across the page, with an ember fringe.", caption: "Hold still", Scan: AuraLeak },
  { n: 16, name: "Spectral arc", idea: "Smooth and crisp: a colour blob behind you, a spectral arc around it, a ring dot orbiting.", caption: "Hold still", Scan: AuraArc },
] as const;

export type ScanNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16;
