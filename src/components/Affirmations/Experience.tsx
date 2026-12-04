"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Cookie from "./Cookie";
import { createMontage } from "./montage";
import { ShellOptions } from "./Shell";
import {
  AFFIRMATIONS,
  PinnedAffirmation,
  dayIndex,
  dealFrom,
  preloadImage,
  type Affirmation,
} from "./today";
// the tokens have to be on the page before the headline and pill, not only once Cookie mounts
import "./system.css";
import s from "./experience.module.css";

type Stage = "montage" | "ask" | "clearing" | "cookie";

const ASK_AT_MS = 3000; // the headline and pill are in by then
const HOLD_MS = 2800; // how long each landscape sits still before it falls
type Weight = "medium" | "light";

const load = (src: string) =>
  new Promise<HTMLImageElement | null>((ok) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => ok(null);
    im.src = src;
  });

/** a readable label from a dropped file's name */
const nameOf = (src: string) =>
  decodeURIComponent(src.split("/").pop() ?? "")
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[-_]+/g, " ");

/*
 * The whole experience. A stipple montage of the affirmations, each scene
 * falling away in patches as the next falls in, on its own. Three seconds in
 * the question is there over it, with a glass pill. Press the pill and every dot
 * falls and fades, the ground goes white, and the fortune cookie is there,
 * holding a random image from the pool. Again deals a new one.
 */
export default function Experience() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const api = useRef<ReturnType<typeof createMontage> | null>(null);
  const [stage, setStage] = useState<Stage>("montage");
  const [aff, setAff] = useState<Affirmation | null>(null);
  const [label, setLabel] = useState("");
  // the note deals from the affirmations plus anything dropped in pool/
  const pool = useRef<Affirmation[]>(AFFIRMATIONS);
  // the next cookie's image is dealt ahead and fetched while the montage
  // plays, so the note is never opened before its picture has arrived
  const upNext = useRef<Affirmation | null>(null);
  const dealAhead = useCallback(() => {
    const a = dealFrom(pool.current);
    upNext.current = a;
    preloadImage(a.src);
  }, []);
  const takeNext = useCallback(() => {
    const a = upNext.current ?? dealFrom(pool.current);
    dealAhead();
    return a;
  }, [dealAhead]);
  const [dots, setDots] = useState(true);
  // PP Kyoto Medium matches her decks; ?kyoto=light tries the finer cut
  const [weight, setWeight] = useState<Weight>("medium");

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    let dead = false;
    // read on the client, after hydration, so ?img= and the local date count
    const start = dayIndex();
    (async () => {
      if (new URLSearchParams(window.location.search).get("kyoto") === "light")
        setWeight("light");
      const files = await fetch("/experiments/affirmations/files", {
        cache: "no-store",
      })
        .then((r) => r.json() as Promise<{ montage: string[]; pool: string[] }>)
        .catch(() => ({ montage: [], pool: [] }));
      // the home page: her landscapes, full bleed; the affirmations until they land
      const scenes = files.montage.length
        ? files.montage
        : AFFIRMATIONS.map((a) => a.src);
      const sceneLabels = files.montage.length
        ? files.montage.map(nameOf)
        : AFFIRMATIONS.map((a) => a.alt);
      const [imgs, extra] = await Promise.all([
        Promise.all(scenes.map(load)),
        Promise.all(files.pool.map(load)),
      ]);
      pool.current = [
        ...AFFIRMATIONS,
        ...extra.flatMap((im, k) =>
          im
            ? [
                {
                  src: files.pool[k],
                  w: im.naturalWidth,
                  h: im.naturalHeight,
                  alt: nameOf(files.pool[k]),
                },
              ]
            : [],
        ),
      ];
      dealAhead();
      const ok = imgs.flatMap((im, k) =>
        im ? [{ im, label: sceneLabels[k] }] : [],
      );
      if (dead || !ok.length) return;
      api.current = createMontage(
        cv,
        ok.map((x) => x.im),
        {
          start: files.montage.length ? 0 : start,
          fit: "cover",
          // the scenes keep falling away and arriving on their own
          holdMs: HOLD_MS,
          onScene: (i) => setLabel(ok[i].label),
          // the cookie mounts while the last fifth of the dots are still falling,
          // so the white ground never sits empty; it sets itself down
          onNearlyClear: () => {
            setAff(takeNext());
            setStage("cookie");
          },
          onCleared: () => {
            api.current?.destroy();
            api.current = null;
            setDots(false);
          },
        },
      );
    })();
    // the question is already there a few seconds in, over the scenes still cycling
    const asking = window.setTimeout(() => setStage((st) => (st === "montage" ? "ask" : st)), ASK_AT_MS);
    let t = 0;
    const onResize = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => api.current?.rebuild(), 150);
    };
    window.addEventListener("resize", onResize);
    return () => {
      dead = true;
      window.removeEventListener("resize", onResize);
      window.clearTimeout(t);
      window.clearTimeout(asking);
      api.current?.destroy();
    };
  }, [dealAhead, takeNext]);

  const press = () => {
    if (stage !== "ask") return;
    setStage("clearing");
    api.current?.clear();
  };

  const reshuffle = useCallback(
    () => setAff(takeNext()),
    [takeNext],
  );

  return (
    <main className={s.root} data-stage={stage}>
      {dots && (
        <canvas
          ref={canvas}
          className={s.canvas}
          role="img"
          aria-label={label}
          onClick={() => api.current?.next()}
        />
      )}
      <div className={s.grain} aria-hidden="true" />
      {stage !== "cookie" && (
        <div className={s.ask} data-on={stage === "ask" ? "" : undefined}>
          <h1 className={s.question} data-weight={weight}>
            What are you in search of?
          </h1>
          <button
            type="button"
            className={s.pill}
            onClick={press}
            tabIndex={stage === "ask" ? 0 : -1}
          >
            Press me bruh
          </button>
        </div>
      )}
      {stage === "cookie" && aff && (
        <div className={s.cookie}>
          <ShellOptions
            value={{
              nav: false,
              white: false,
              clear: true,
              onAgain: reshuffle,
            }}
          >
            <PinnedAffirmation value={aff}>
              <Cookie />
            </PinnedAffirmation>
          </ShellOptions>
        </div>
      )}
    </main>
  );
}
