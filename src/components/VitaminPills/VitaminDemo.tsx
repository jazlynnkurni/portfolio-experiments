"use client";

import Link from "next/link";
import Drift from "./Drift";
import RollCall from "./RollCall";
import Blister from "./Blister";
import Fizz from "./Fizz";
import Nudge from "./Nudge";
import { DIRECTIONS } from "./field";
import s from "./vitamin.module.css";

const VIEWS = [Drift, RollCall, Blister, Fizz, Nudge];

export default function VitaminDemo({ direction }: { direction: 1 | 2 | 3 | 4 | 5 }) {
  const View = VIEWS[direction - 1];
  const d = DIRECTIONS[direction - 1];
  return (
    <main className={s.page}>
      <div className={s.stage}>
        <View />
        <div className={s.caption}>
          <h1 className={s.name}>{d.name}</h1>
          <p className={s.idea}>{d.idea}</p>
          <ol className={s.switcher}>
            {DIRECTIONS.map((x) => (
              <li key={x.n}>
                <Link
                  href={`/experiments/vitamin-pills/${x.n}`}
                  className={s.switch}
                  aria-current={x.n === direction ? "page" : undefined}
                  aria-label={`${x.n}, ${x.name}`}
                >
                  {x.n}
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </main>
  );
}
