"use client";

import Drift from "./Drift";
import RollCall from "./RollCall";
import Blister from "./Blister";
import Fizz from "./Fizz";
import Nudge from "./Nudge";
import s from "./vitamin.module.css";

const VIEWS = [Drift, RollCall, Blister, Fizz, Nudge];

/** the plate alone on a black page, nothing under it */
export default function VitaminDemo({ direction }: { direction: 1 | 2 | 3 | 4 | 5 }) {
  const View = VIEWS[direction - 1];
  return (
    <main className={`${s.page} ${s.solo}`}>
      <div className={s.stage}>
        <View />
      </div>
    </main>
  );
}
