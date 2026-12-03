"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { DIRECTIONS } from "./today";
import s from "./shell.module.css";

type Props = {
  n: 1 | 2 | 3 | 4 | 5;
  /** the one line under the object, hidden once the image is out */
  hint: string;
  done: boolean;
  onAgain: () => void;
  dark?: boolean;
  children: ReactNode;
};

/** a full-viewport stage, the direction switcher, one hint line and a replay */
export default function Shell({ n, hint, done, onAgain, dark, children }: Props) {
  return (
    <main className={s.stage} data-dark={dark ? "" : undefined}>
      <nav className={s.switch} aria-label="Directions">
        {DIRECTIONS.map((d) => (
          <Link
            key={d.n}
            href={`/experiments/affirmations/${d.n}`}
            className={s.num}
            aria-current={d.n === n ? "page" : undefined}
            title={d.name}
          >
            {d.n}
          </Link>
        ))}
      </nav>
      <div className={s.object}>{children}</div>
      <div className={s.foot}>
        <p className={s.hint} data-off={done ? "" : undefined} aria-live="polite">
          {hint}
        </p>
        <button type="button" className={s.again} data-on={done ? "" : undefined} onClick={onAgain} tabIndex={done ? 0 : -1}>
          Again
        </button>
      </div>
    </main>
  );
}
