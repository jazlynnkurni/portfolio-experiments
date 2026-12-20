"use client";

// Home 6, Cover: a recreation of the "Orb." poster she found on Cosmos (by
// @oversettext; credit them if this goes public). The clear orb, before anyone fills it with their colour, over
// "Ora." (her name for it, after the "Orb." of the poster) in a condensed
// editorial serif and her line under it, all on one
// centre line, on white. The lens drops onto
// this orb and the aura colour fills it (see cover-layout.ts).
// Font: the poster's face is uncredited; Instrument Serif is the closest
// free match.

import ClearOrb from "./ClearOrb";
import { coverLayout, serif } from "./cover-layout";
import s from "./home.module.css";
import type { HomeProps } from "./index";

export default function Cover({ show, w, h, cx }: HomeProps) {
  const L = coverLayout(w, h);
  const r = L.R;
  const top = L.cy - r;

  return (
    <div className={s.layer} data-show={show}>
      <ClearOrb r={r} paused={!show} className={s.clearOrb} style={{ left: cx - r, top }} />
      <h1 className={`${serif.className} ${s.coverWord}`} style={{ top: L.wordTop, fontSize: L.word }}>
        Ora.
      </h1>
      <p className={`${serif.className} ${s.coverTag}`} style={{ top: L.baseline + Math.round(L.tag * 0.9), fontSize: L.tag }}>
        vibe checking your aura real quick
      </p>
    </div>
  );
}
