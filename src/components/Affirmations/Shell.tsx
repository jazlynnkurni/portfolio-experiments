"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { DIRECTIONS, preloadImage, useToday } from "./today";
import s from "./shell.module.css";

type Props = {
  n: 1 | 2 | 3 | 4 | 5 | 6;
  /** the one line under the object, hidden once the image is out */
  hint: string;
  done: boolean;
  onAgain: () => void;
  dark?: boolean;
  children: ReactNode;
};

type Options = {
  /** the 1 to 6 switcher; off when a reveal sits inside a bigger experience */
  nav: boolean;
  /** a pure white ground instead of paper */
  white: boolean;
  /** no ground at all, for a reveal laid over another layer */
  clear?: boolean;
  /** told whenever Again is pressed, so a host can deal a new image */
  onAgain?: () => void;
};

const ShellCtx = createContext<Options>({ nav: true, white: false });
/** set from outside to host a reveal without its switcher */
export const ShellOptions = ShellCtx.Provider;

/** a full-viewport stage, the direction switcher, one hint line and a replay */
export default function Shell({ n, hint, done, onAgain, dark, children }: Props) {
  const o = useContext(ShellCtx);
  // fetch the reveal's image the moment the page is up, not when it is painted
  const aff = useToday();
  useEffect(() => {
    preloadImage(aff.src);
  }, [aff.src]);
  return (
    <main className={s.stage} data-dark={dark ? "" : undefined} data-white={o.white ? "" : undefined} data-clear={o.clear ? "" : undefined}>
      <nav className={s.switch} aria-label="Directions" hidden={!o.nav}>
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
        <button type="button" className={s.again} data-on={done ? "" : undefined} onClick={() => {
            onAgain();
            o.onAgain?.();
          }}
          tabIndex={done ? 0 : -1}>
          Again
        </button>
      </div>
    </main>
  );
}
