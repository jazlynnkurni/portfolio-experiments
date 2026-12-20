"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ComponentType, type CSSProperties, type ReactNode } from "react";
import OpenHydrant from "@/components/OpenHydrant/OpenHydrant";
import SunThroughLeaves from "@/components/SunThroughLeaves/SunThroughLeaves";
import QuietAfternoon from "@/components/QuietAfternoon/QuietAfternoon";
import { typewriter } from "@/components/OpenHydrant/font";
import { Nav, Footer } from "@/components/Sandbox/Chrome";
import styles from "./HomeDirections.module.css";

/**
 * Five ways the home page could carry the dot pieces, after Bao To's site: a
 * live scene up top, the work in the middle, a scene you can switch at the end.
 * The work list and the chrome stay the same in all five, so the only thing
 * that changes between directions is where the pieces sit and what they say.
 */

type Key = "hydrant" | "leaves" | "nap";
type Scene = { key: Key; ar: number; Piece: ComponentType<{ variant?: "full" | "embed" }> };

const SCENES: Scene[] = [
  { key: "hydrant", ar: 4 / 5, Piece: OpenHydrant },
  { key: "leaves", ar: 4 / 5, Piece: SunThroughLeaves },
  { key: "nap", ar: 3 / 2, Piece: QuietAfternoon },
];
const scene = (k: Key) => SCENES.find((s) => s.key === k)!;

const HOME = process.env.NODE_ENV === "development" ? "http://localhost:5330" : "https://jazlynnwashere.com";

// Verbatim from the live home's project list.
const PROJECTS = [
  { t: "Eden", y: "2026", role: "Founding design engineer", s: "Designing the HUD interface and shipping the iOS companion app for smartglasses", href: HOME + "/work/eden.html" },
  { t: "Manus AI", y: "2025", role: "Product designer", s: "Designing an AI community platform to drive adoption", href: HOME + "/work/manus-ai.html" },
  { t: "Second Self", y: "2026", role: "Design engineer", s: "Building an AI agent that lives on your own Mac", href: "https://devpost.com/software/second-self-giwmxh", ext: true },
  { t: "Conduit Commerce", y: "2026", role: "Product design lead", s: "Designing and shipping a B2B SaaS website for an AI-feature launch", href: HOME + "/work/conduit-commerce.html" },
  { t: "Olive", y: "2025", role: "Product designer", s: "Designing an AI-powered carbon tracking app", href: "https://drive.google.com/file/d/15-mX_sIkPU_Ww4R1UueWG10Wv9CQbhEy/view", ext: true },
  { t: "SomiaCX", y: "2024", role: "Product designer", s: "Architecting a unified UVP system for three financial subsidiaries", href: HOME + "/work/somia-cx.html" },
];

/* Mounts its piece only while it is on screen, so the hero and the footer
   scene never hold two WebGL contexts at once. */
function Live({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { rootMargin: "120px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={styles.live}>
      {on ? children : null}
    </div>
  );
}

/* One plate in a stage of fixed height, so switching between a portrait and
   a landscape piece never moves anything around it. */
function Stage({ k }: { k: Key }) {
  const { ar, Piece } = scene(k);
  return (
    <div className={styles.stage}>
      <div className={styles.plate} style={{ "--ar": ar } as CSSProperties}>
        <Live key={k}>
          <Piece variant="embed" />
        </Live>
      </div>
    </div>
  );
}

/* The names under a plate, Bao's row: press one and the plate becomes it. */
function Names({ current, onPick, more }: { current: Key; onPick: (k: Key) => void; more?: boolean }) {
  return (
    <div className={`${styles.names} ${typewriter.className}`}>
      {SCENES.map((s) => (
        <button key={s.key} type="button" className={styles.name} aria-pressed={s.key === current} onClick={() => onPick(s.key)}>
          {s.key}
        </button>
      ))}
      {more && (
        <a className={styles.name} href="/sandbox">
          all experiments
        </a>
      )}
    </div>
  );
}

function Switcher({ initial, more = true }: { initial: Key; more?: boolean }) {
  const [k, setK] = useState<Key>(initial);
  return (
    <>
      <Stage k={k} />
      <Names current={k} onPick={setK} more={more} />
    </>
  );
}

function Head() {
  return (
    <div className={styles.head}>
      <h1>Design engineer who creates charming products.</h1>
      <div className={styles.lede}>
        <p>Prev @ Manus AI, Lovable. HCI @ Columbia University &rsquo;27.</p>
      </div>
    </div>
  );
}

function Work() {
  return (
    <section id="work" className={`wrap ${styles.work}`}>
      <ul className={styles.list}>
        {PROJECTS.map((p) => (
          <li key={p.t}>
            <a className={styles.row} href={p.href} {...(p.ext ? { target: "_blank", rel: "noopener" } : {})}>
              <span className={styles.title}>{p.t}</span>
              <span className={styles.meta}>
                <span>{p.role}</span>
                <span className={styles.year}>{p.y}</span>
              </span>
              <span className={styles.line}>{p.s}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* Hours in New York decide the hero in direction 5. */
function nyHour() {
  return Number(new Date().toLocaleString("en-US", { timeZone: "America/New_York", hour: "numeric", hour12: false })) % 24;
}
function nyTime() {
  return new Date().toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
}
function byHour(h: number): Key {
  if (h >= 5 && h < 12) return "leaves";
  if (h >= 12 && h < 17) return "nap";
  return "hydrant";
}

/* the clock as an outside store: empty on the server and in the first
   client render, so the two agree, then the real time every 30s */
const subscribeClock = (cb: () => void) => {
  const id = setInterval(cb, 30_000);
  return () => clearInterval(id);
};

function Clocked() {
  const time = useSyncExternalStore(subscribeClock, nyTime, () => "");
  const [picked, setPicked] = useState<Key | null>(null);
  const k = picked ?? (time ? byHour(nyHour()) : null);
  const setK = setPicked;
  return (
    <>
      {k ? <Stage k={k} /> : <div className={styles.stage} />}
      <p className={`${styles.caption} ${typewriter.className}`}>
        <span>{time ? `${time} in New York.` : " "}</span>
        <span>Design engineer who creates charming products.</span>
      </p>
      {k && <Names current={k} onPick={setK} />}
    </>
  );
}

export default function HomeDirections({ n }: { n: number }) {
  return (
    <div className={`rv ${styles.page}`} data-home-dir={n}>
      <Nav />
      <main>
        {n === 1 && (
          /* 1. Bao straight: the scene is the hero, with no words over it */
          <>
            <section className={`${styles.hero} ${styles.tall}`}>
              <Stage k="hydrant" />
            </section>
            <Work />
            <section className={styles.end}>
              <Switcher initial="leaves" />
            </section>
          </>
        )}

        {n === 2 && (
          /* 2. The caption is the intro: who she is, typed under the plate like the piece's own lines */
          <>
            <section className={`${styles.hero} ${styles.tall}`}>
              <Stage k="hydrant" />
              <p className={`${styles.caption} ${typewriter.className}`}>
                <span>Jazlynn Kurniandra.</span>
                <span>Design engineer who creates charming products.</span>
                <span>Prev @ Manus AI, Lovable. HCI @ Columbia University &rsquo;27.</span>
              </p>
            </section>
            <Work />
            <section className={styles.end}>
              <Switcher initial="leaves" />
            </section>
          </>
        )}

        {n === 3 && (
          /* 3. Quiet head, work first, every scene saved for the end */
          <>
            <section className={`wrap ${styles.hero} ${styles.textHero}`}>
              <Head />
            </section>
            <Work />
            <section className={`${styles.end} ${styles.big}`}>
              <Switcher initial="hydrant" />
            </section>
          </>
        )}

        {n === 4 && (
          /* 4. Head and switcher side by side up top; the end is just a door to the sandbox */
          <>
            <section className={`wrap ${styles.hero} ${styles.split}`}>
              <Head />
              <div className={styles.splitScene}>
                <Switcher initial="hydrant" more={false} />
              </div>
            </section>
            <Work />
            <section className={`wrap ${styles.door}`}>
              <a href="/sandbox" className={typewriter.className}>
                Things I built while waiting for my agents to work
              </a>
            </section>
          </>
        )}

        {n === 5 && (
          /* 5. Her local time picks the scene: leaves in the morning, the nap after lunch, the hydrant into the evening */
          <>
            <section className={`${styles.hero} ${styles.tall}`}>
              <Clocked />
            </section>
            <Work />
            <section className={`wrap ${styles.door}`}>
              <a href="/sandbox" className={typewriter.className}>
                Things I built while waiting for my agents to work
              </a>
            </section>
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
