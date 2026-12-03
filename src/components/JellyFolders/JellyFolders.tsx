"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { makeRimMap, supportsBackdropUrl } from "./refraction";
import styles from "./JellyFolders.module.css";

/*
  JELLY FOLDERS
  -------------
  Four thick, tinted glass folders. The front pocket is a slab of jelly glass:
  it blurs and tints what is inside, bends it at the rim, and carries the
  folder name engraved into its surface, so the sheets bleed through the glass
  instead of being hidden by it.

  Files can also lie loose, scattered over the empty page. Press a folder and
  it vacuums every loose file in, one after another in a fresh random order
  each time, each sheet accelerating into the mouth of the pocket and dropping
  in behind the glass. "Scatter files" throws everything back out.

  Any file can be picked up: it lifts off the page under the cursor, tilts a
  little and swings with the speed of the hand. Let go over a folder and it is
  pulled in; let go anywhere else and it stays there. Drop files from the
  desktop on a folder to add them. Click a file to open it.
*/

type Kind = "image" | "text" | "file" | "blank";

export type JellyDoc = {
  id: string;
  name: string;
  kind: Kind;
  url?: string;
  excerpt?: string;
  ext?: string;
};

export type JellyFolder = {
  id: string;
  label: string;
  /** Glass tint as "r g b". */
  tint: string;
  docs: JellyDoc[];
};

type Loose = {
  doc: JellyDoc;
  /** Centre as a fraction of the page, so a resize keeps the spread. */
  fx: number;
  fy: number;
  r: number;
};

type JellyFoldersProps = {
  variant?: "full" | "embed";
  folders?: JellyFolder[];
  /** Start with every file loose on the page instead of inside the folders. */
  startScattered?: boolean;
};

// The pocket's size is fixed so one refraction map fits every folder.
const POCKET_W = 248;
const POCKET_R = 24;
const POCKET_H = 140;
const RIM = 22;
const MAX_SHOWN = 4;
const SHEET_W = 176;
const SHEET_H = 172;
const DOCS_TOP = 30;
// Cards flying in hand off this far above their resting spot, clear of the
// pocket rim, so they drop in behind the glass and never pop through it.
const SUCK_LIFT = 136;
const LOOSE_SCALE = 0.8;
const PICK_THRESHOLD = 4;
const PICK_TILT = 4;
const SWAY = 0.9;
const MAX_TILT = 14;
const TEXT_EXT = ["txt", "md", "mdx", "json", "csv", "js", "ts", "tsx", "jsx", "css", "html", "swift", "py", "yml", "yaml"];
const EASE_OUT = "cubic-bezier(0.2, 0.8, 0.1, 1)";
// Suction: slow to leave, fastest at the mouth, then the drop-in eases it out.
const EASE_SUCK = "cubic-bezier(0.55, 0, 0.85, 0.3)";

const SQUISH: Keyframe[] = [
  { transform: "scale(1, 1)" },
  { transform: "scale(1.05, 0.93)", offset: 0.26 },
  { transform: "scale(0.975, 1.03)", offset: 0.5 },
  { transform: "scale(1.01, 0.992)", offset: 0.74 },
  { transform: "scale(1, 1)" },
];

const IMG = "/experiments/jelly-folders";
const img = (id: string, name: string): JellyDoc => ({ id, name: `${name}.jpg`, kind: "image", url: `${IMG}/${name}.jpg` });

const DEFAULT_FOLDERS: JellyFolder[] = [
  { id: "docs", label: "Docs", tint: "52 4 20", docs: [img("s1", "healing-journey"), img("s2", "sisyphus-fun")] },
  { id: "images", label: "Images", tint: "169 153 57", docs: [img("s3", "passive-income"), img("s4", "stay-rich")] },
  { id: "notes", label: "Notes", tint: "155 166 156", docs: [img("s5", "idk-idc-idgaf"), img("s6", "lowkey-dgaf")] },
  { id: "misc", label: "Misc", tint: "130 122 133", docs: [img("s7", "always-win"), img("s8", "everything-alright")] },
];

let uid = 0;
const nextId = () => `d${Date.now().toString(36)}${(uid++).toString(36)}`;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

function shuffle<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

async function readFile(file: File): Promise<JellyDoc> {
  const ext = (file.name.split(".").pop() ?? "").toLowerCase();
  const url = URL.createObjectURL(file);
  if (file.type.startsWith("image/")) {
    return { id: nextId(), name: file.name, kind: "image", url, ext };
  }
  if ((file.type.startsWith("text/") || TEXT_EXT.includes(ext)) && file.size < 200_000) {
    const excerpt = (await file.text()).slice(0, 520);
    return { id: nextId(), name: file.name, kind: "text", url, excerpt, ext };
  }
  return { id: nextId(), name: file.name, kind: "file", url, ext: ext || "file" };
}

/** Where a sheet sits in a folder holding `count` visible sheets, as the newest. */
function stackPose(count: number) {
  const n = Math.min(count, MAX_SHOWN);
  const o = (n - 1) / 2;
  return { x: o * 14, y: (n - 1) * 9, r: o * 2.6 };
}

type Box = { l: number; t: number; r: number; b: number };

/**
  Best-candidate scatter: for each card try a few dozen random spots in the
  empty page, skip any that land on the folders or the controls, and keep the
  one furthest from the cards already placed. Reads as random but never piles.
*/
function placeCards(n: number, W: number, H: number, blocks: Box[], taken: { x: number; y: number }[]) {
  const hw = (SHEET_W * LOOSE_SCALE) / 2 + 10;
  const hh = (SHEET_H * LOOSE_SCALE) / 2 + 10;
  const pad = 16;
  const pts = [...taken];
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    let best: { x: number; y: number } | null = null;
    let bestScore = -1;
    for (let t = 0; t < 80; t++) {
      const x = rand(pad + hw, Math.max(pad + hw, W - pad - hw));
      const y = rand(pad + hh, Math.max(pad + hh, H - pad - hh));
      const hits = blocks.some((b) => x + hw > b.l && x - hw < b.r && y + hh > b.t && y - hh < b.b);
      if (hits) continue;
      const score = pts.reduce((m, p) => Math.min(m, Math.hypot(p.x - x, p.y - y)), Infinity);
      if (score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
    // No empty room left (a narrow phone): let it rest anywhere.
    const p = best ?? { x: rand(hw, W - hw), y: rand(hh, H - hh) };
    pts.push(p);
    out.push(p);
  }
  return out;
}

/** The tilt follows the hand: a small lean toward the grip plus a swing with speed. */
function sway(d: Drag) {
  if (!d.el) return;
  const now = performance.now();
  if (now - d.lastT > 50) d.vx *= 0.8;
  const target = clamp(d.base + d.vx * SWAY, -MAX_TILT, MAX_TILT);
  d.tilt += (target - d.tilt) * 0.2;
  d.el.style.rotate = `${d.tilt}deg`;
  d.raf = requestAnimationFrame(() => sway(d));
}

type Drag = {
  id: string;
  from: "loose" | "folder";
  folderId?: string;
  /** Rotation the sheet had in its folder, so it leaves without a snap. */
  sheetR: number;
  pointerId: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  moved: boolean;
  item?: Loose;
  el?: HTMLElement | null;
  base: number;
  tilt: number;
  vx: number;
  lastX: number;
  lastT: number;
  overId: string | null;
  raf: number;
  listeners: AbortController;
};

export default function JellyFolders({
  variant = "full",
  folders: initial,
  startScattered = true,
}: JellyFoldersProps) {
  const seed = initial ?? DEFAULT_FOLDERS;
  const [folders, setFolders] = useState<JellyFolder[]>(() =>
    startScattered ? seed.map((f) => ({ ...f, docs: [] })) : seed,
  );
  const [loose, setLoose] = useState<Loose[]>([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const [fresh, setFresh] = useState<Record<string, "fade" | "solid">>({});
  const [refract, setRefract] = useState(false);
  const [map, setMap] = useState("");
  const filterId = `jelly-${useId().replace(/:/g, "")}`;

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<HTMLDivElement | null>(null);
  const bodies = useRef<Record<string, HTMLDivElement | null>>({});
  const looseEls = useRef<Record<string, HTMLElement | null>>({});
  const squishes = useRef<Record<string, Animation | undefined>>({});
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});
  const urls = useRef<string[]>([]);
  const dragDepth = useRef<Record<string, number>>({});
  const looseRef = useRef<Loose[]>([]);
  const foldersRef = useRef<JellyFolder[]>(folders);
  const origins = useRef<Record<string, { x: number; y: number }>>({});
  const inFlight = useRef(0);
  const drag = useRef<Drag | null>(null);
  const swallowClickUntil = useRef(0);

  // Layout effects, so the refs are current straight after a flushSync.
  useLayoutEffect(() => {
    looseRef.current = loose;
  }, [loose]);
  useLayoutEffect(() => {
    foldersRef.current = folders;
  }, [folders]);

  useEffect(() => {
    if (!supportsBackdropUrl()) return;
    const href = makeRimMap(POCKET_W, POCKET_H, POCKET_R, RIM);
    queueMicrotask(() => {
      setMap(href);
      setRefract(Boolean(href));
    });
  }, []);

  useEffect(() => {
    const list = urls.current;
    return () => list.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  /** Page-space boxes the loose cards keep off: the folders and the controls. */
  const measure = useCallback(() => {
    const wrap = wrapRef.current!;
    const w = wrap.getBoundingClientRect();
    const rel = (el: Element | null, inflate: number): Box[] => {
      if (!el) return [];
      const r = el.getBoundingClientRect();
      return [{ l: r.left - w.left - inflate, t: r.top - w.top - inflate, r: r.right - w.left + inflate, b: r.bottom - w.top + inflate }];
    };
    return {
      W: wrap.clientWidth,
      H: wrap.clientHeight,
      wrapRect: w,
      blocks: [...rel(gridRef.current, 24), ...rel(controlsRef.current, 16)],
    };
  }, []);

  // First paint: lay the seed files out over the empty page, no motion.
  useLayoutEffect(() => {
    if (!startScattered) return;
    const docs = seed.flatMap((f) => f.docs);
    if (!docs.length) return;
    const { W, H, blocks } = measure();
    const pts = placeCards(docs.length, W, H, blocks, []);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoose(docs.map((doc, i) => ({ doc, fx: pts[i].x / W, fy: pts[i].y / H, r: rand(-14, 14) })));
    // Seeds are read once, like useState's initial value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cards just thrown out of the folders fly from where they sat to their spot.
  useLayoutEffect(() => {
    const ids = Object.keys(origins.current);
    if (!ids.length) return;
    const wrap = wrapRef.current!;
    const W = wrap.clientWidth;
    const H = wrap.clientHeight;
    const byId = new Map(loose.map((l) => [l.doc.id, l]));
    shuffle(ids).forEach((id, i) => {
      const el = looseEls.current[id];
      const item = byId.get(id);
      const from = origins.current[id];
      if (!el || !item) return;
      const dx = from.x - item.fx * W;
      const dy = from.y - item.fy * H;
      el.animate(
        [
          { transform: `translate(${dx}px, ${dy}px) rotate(0deg) scale(1)` },
          { transform: `translate(0px, 0px) rotate(${item.r}deg) scale(${LOOSE_SCALE})` },
        ],
        { duration: rand(420, 560), delay: i * 40 + rand(0, 40), easing: EASE_OUT, fill: "backwards" },
      );
    });
    origins.current = {};
  }, [loose]);

  const bump = useCallback((folderId: string) => {
    const body = bodies.current[folderId];
    if (!body || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    squishes.current[folderId]?.cancel();
    squishes.current[folderId] = body.animate(SQUISH, { duration: 620, easing: "cubic-bezier(0.3, 0.7, 0.4, 1)" });
  }, []);

  const markFresh = useCallback((ids: string[], how: "fade" | "solid") => {
    setFresh((prev) => ({ ...prev, ...Object.fromEntries(ids.map((id) => [id, how])) }));
    window.setTimeout(() => {
      setFresh((prev) => {
        const next = { ...prev };
        ids.forEach((id) => delete next[id]);
        return next;
      });
    }, 700);
  }, []);

  const addFiles = useCallback(async (folderId: string, files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    const docs = await Promise.all(list.map(readFile));
    docs.forEach((d) => d.url && urls.current.push(d.url));
    setFolders((fs) => fs.map((f) => (f.id === folderId ? { ...f, docs: [...f.docs, ...docs] } : f)));
    markFresh(docs.map((d) => d.id), "fade");
    bump(folderId);
  }, [markFresh, bump]);

  /**
    Fly loose cards into a folder. Many at once is the vacuum (random order,
    staggered); one is a card let go over the folder.
  */
  const flyIn = useCallback((items: Loose[], folderId: string) => {
    const body = bodies.current[folderId];
    const folder = foldersRef.current.find((f) => f.id === folderId);
    if (!items.length || !body || !folder) return;
    inFlight.current += items.length;
    setBusy(true);

    const { W, H, wrapRect } = measure();
    const fr = body.getBoundingClientRect();
    const fx = fr.left - wrapRect.left;
    const fy = fr.top - wrapRect.top;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const many = items.length > 1;

    const arrive = (doc: JellyDoc) => {
      setLoose((l) => l.filter((x) => x.doc.id !== doc.id));
      setFolders((fs) => fs.map((f) => (f.id === folderId ? { ...f, docs: [...f.docs, doc] } : f)));
      markFresh([doc.id], "solid");
      bump(folderId);
      inFlight.current -= 1;
      if (inFlight.current === 0) setBusy(false);
    };

    (many ? shuffle(items) : items).forEach((item, i) => {
      const el = looseEls.current[item.doc.id];
      if (!el || reduced) {
        arrive(item.doc);
        return;
      }
      const pose = stackPose(folder.docs.length + i + 1);
      const cx = item.fx * W;
      const cy = item.fy * H;
      const tx = fx + POCKET_W / 2 + pose.x;
      const ty = fy + DOCS_TOP + pose.y - SUCK_LIFT + SHEET_H / 2;
      const dx = tx - cx;
      const dy = ty - cy;
      // A sideways bow on the way in, so the cards swirl toward the mouth
      // instead of sliding on rails.
      const len = Math.hypot(dx, dy) || 1;
      const bow = (many ? rand(-1, 1) : rand(-0.4, 0.4)) * Math.min(90, len * 0.25);
      const mx = dx * 0.5 + (-dy / len) * bow;
      const my = dy * 0.5 + (dx / len) * bow;
      const anim = el.animate(
        [
          { transform: `translate(0px, 0px) rotate(${item.r}deg) scale(${LOOSE_SCALE})` },
          {
            transform: `translate(${mx}px, ${my}px) rotate(${item.r * 0.4}deg) scale(${(LOOSE_SCALE + 1) / 2})`,
            offset: 0.5,
          },
          { transform: `translate(${dx}px, ${dy}px) rotate(${pose.r}deg) scale(1)` },
        ],
        many
          ? { duration: rand(480, 640), delay: i * 70 + rand(0, 60), easing: EASE_SUCK, fill: "forwards" }
          : { duration: clamp(len * 0.9, 220, 420), easing: EASE_SUCK, fill: "forwards" },
      );
      anim.finished.then(() => arrive(item.doc), () => arrive(item.doc));
    });
  }, [measure, markFresh, bump]);

  /** Throw every file out of the folders onto the empty page. */
  const scatter = useCallback(() => {
    if (inFlight.current) return;
    const all = folders.flatMap((f) => f.docs.map((doc) => ({ doc, folderId: f.id })));
    if (!all.length) return;
    const { W, H, wrapRect, blocks } = measure();
    const wrap = wrapRef.current!;

    all.forEach(({ doc, folderId }) => {
      const sheet = wrap.querySelector(`[data-doc="${doc.id}"]`);
      const r = (sheet ?? bodies.current[folderId])?.getBoundingClientRect();
      if (r) origins.current[doc.id] = { x: r.left + r.width / 2 - wrapRect.left, y: r.top + r.height / 2 - wrapRect.top };
    });

    const taken = looseRef.current.map((l) => ({ x: l.fx * W, y: l.fy * H }));
    const pts = placeCards(all.length, W, H, blocks, taken);
    setFolders((fs) => fs.map((f) => ({ ...f, docs: [] })));
    setLoose((l) => [
      ...l,
      ...all.map(({ doc }, i) => ({ doc, fx: pts[i].x / W, fy: pts[i].y / H, r: rand(-14, 14) })),
    ]);
  }, [folders, measure]);

  /* ---------- pick up and carry ---------- */

  const folderUnder = (x: number, y: number) => {
    for (const [id, el] of Object.entries(bodies.current)) {
      const r = el?.getBoundingClientRect();
      if (r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return id;
    }
    return null;
  };

  const lift = useCallback((d: Drag) => {
    const wrap = wrapRef.current!;
    const { W, H, wrapRect } = measure();
    let item: Loose | undefined;

    if (d.from === "folder") {
      // Lift the sheet out of its pocket: it becomes a loose card exactly where it sat.
      const sheet = wrap.querySelector<HTMLElement>(`[data-doc="${d.id}"]`);
      const folder = foldersRef.current.find((f) => f.id === d.folderId);
      const doc = folder?.docs.find((x) => x.id === d.id);
      if (!sheet || !folder || !doc) return false;
      const r = sheet.getBoundingClientRect();
      item = {
        doc,
        fx: (r.left + r.width / 2 - wrapRect.left) / W,
        fy: (r.top + r.height / 2 - wrapRect.top) / H,
        r: d.sheetR,
      };
      const next = item;
      flushSync(() => {
        setFolders((fs) => fs.map((f) => (f.id === folder.id ? { ...f, docs: f.docs.filter((x) => x.id !== d.id) } : f)));
        setLoose((l) => [...l, next]);
      });
    } else {
      item = looseRef.current.find((l) => l.doc.id === d.id);
    }

    const el = looseEls.current[d.id];
    if (!item || !el) return false;
    d.item = item;
    d.el = el;
    // Grabbed right of centre leans right, left leans left.
    const box = el.getBoundingClientRect();
    d.base = d.startX >= box.left + box.width / 2 ? PICK_TILT : -PICK_TILT;
    if (d.from === "folder") {
      // It was full size in the pocket; start there and settle to the lifted size.
      el.style.transition = "none";
      el.style.scale = String(1 / LOOSE_SCALE);
      void el.offsetWidth;
      el.style.transition = "";
      el.style.scale = "";
    }
    el.classList.add(styles.lifted);
    // Keep the carry when the cursor leaves the window; harmless if refused.
    try { wrap.setPointerCapture(d.pointerId); } catch {}
    d.raf = requestAnimationFrame(() => sway(d));
    return true;
  }, [measure]);

  const onMove = useCallback((e: PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    d.dx = e.clientX - d.startX;
    d.dy = e.clientY - d.startY;
    if (!d.moved) {
      if (Math.hypot(d.dx, d.dy) < PICK_THRESHOLD) return;
      d.moved = true;
      if (!lift(d)) {
        drag.current = null;
        return;
      }
    }
    const now = performance.now();
    const dt = Math.max(now - d.lastT, 1);
    d.vx += (((e.clientX - d.lastX) / dt) * 16 - d.vx) * 0.35;
    d.lastX = e.clientX;
    d.lastT = now;
    if (d.el) d.el.style.translate = `${d.dx}px ${d.dy}px`;
    const overId = folderUnder(e.clientX, e.clientY);
    if (overId !== d.overId) {
      d.overId = overId;
      setOver(overId);
    }
  }, [lift]);

  const onUp = useCallback((e: PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    d.listeners.abort();
    if (!d.moved || !d.el || !d.item) return;

    cancelAnimationFrame(d.raf);
    swallowClickUntil.current = performance.now() + 300;
    const wrap = wrapRef.current!;
    if (wrap.hasPointerCapture(d.pointerId)) wrap.releasePointerCapture(d.pointerId);
    const W = wrap.clientWidth;
    const H = wrap.clientHeight;

    // Bake the carry into the card's resting pose so nothing jumps on release.
    const placed: Loose = {
      ...d.item,
      fx: clamp(d.item.fx * W + d.dx, 0, W) / W,
      fy: clamp(d.item.fy * H + d.dy, 0, H) / H,
      r: d.item.r + d.tilt,
    };
    flushSync(() => {
      setLoose((l) => l.map((x) => (x.doc.id === d.id ? placed : x)));
      setOver(null);
    });
    d.el.style.translate = "";
    d.el.style.rotate = "";
    d.el.classList.remove(styles.lifted);

    if (d.overId && e.type === "pointerup") flyIn([placed], d.overId);
  }, [flyIn]);

  const onPick = (docId: string, from: "loose" | "folder", folderId?: string, sheetR = 0) =>
    (e: React.PointerEvent) => {
      if (e.button !== 0 || drag.current || inFlight.current) return;
      drag.current = {
        id: docId, from, folderId, sheetR, pointerId: e.pointerId,
        startX: e.clientX, startY: e.clientY, dx: 0, dy: 0, moved: false,
        base: 0, tilt: 0, vx: 0, lastX: e.clientX, lastT: performance.now(),
        overId: null, raf: 0, listeners: new AbortController(),
      };
      const { signal } = drag.current.listeners;
      window.addEventListener("pointermove", onMove, { signal });
      window.addEventListener("pointerup", onUp, { signal });
      window.addEventListener("pointercancel", onUp, { signal });
    };

  useEffect(() => () => {
    drag.current?.listeners.abort();
    if (drag.current) cancelAnimationFrame(drag.current.raf);
  }, []);

  const acceptsFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");
  const inFolders = folders.reduce((n, f) => n + f.docs.length, 0);

  return (
    <div
      ref={wrapRef}
      className={`${styles.wrap} ${variant === "embed" ? styles.embed : ""}`}
      onClickCapture={(e) => {
        // A carry ends with a click on whatever was under it; that is not a click.
        if (performance.now() < swallowClickUntil.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      {refract ? (
        <svg className={styles.defs} aria-hidden="true" focusable="false">
          <filter
            id={filterId}
            x="0" y="0" width={POCKET_W} height={POCKET_H}
            filterUnits="userSpaceOnUse"
            primitiveUnits="userSpaceOnUse"
            colorInterpolationFilters="sRGB"
          >
            <feImage href={map} x="0" y="0" width={POCKET_W} height={POCKET_H} preserveAspectRatio="none" result="map" />
            <feDisplacementMap in="SourceGraphic" in2="map" scale="34" xChannelSelector="R" yChannelSelector="G" result="dr" />
            <feDisplacementMap in="SourceGraphic" in2="map" scale="38" xChannelSelector="R" yChannelSelector="G" result="dg" />
            <feDisplacementMap in="SourceGraphic" in2="map" scale="42" xChannelSelector="R" yChannelSelector="G" result="db" />
            <feColorMatrix in="dr" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />
            <feColorMatrix in="dg" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="g" />
            <feColorMatrix in="db" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="b" />
            <feBlend in="r" in2="g" mode="screen" result="rg" />
            <feBlend in="rg" in2="b" mode="screen" />
          </filter>
        </svg>
      ) : null}

      <div ref={gridRef} className={styles.grid}>
        {folders.map((folder) => {
          const shown = folder.docs.slice(-MAX_SHOWN);
          const n = shown.length;
          return (
            <div
              key={folder.id}
              className={`${styles.folder} ${over === folder.id ? styles.over : ""}`}
              style={{ "--tint": folder.tint } as React.CSSProperties}
              onDragEnter={(e) => {
                if (!acceptsFiles(e)) return;
                dragDepth.current[folder.id] = (dragDepth.current[folder.id] ?? 0) + 1;
                setOver(folder.id);
              }}
              onDragOver={(e) => {
                if (!acceptsFiles(e)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "copy";
              }}
              onDragLeave={() => {
                dragDepth.current[folder.id] = Math.max((dragDepth.current[folder.id] ?? 1) - 1, 0);
                if (dragDepth.current[folder.id] === 0) setOver((o) => (o === folder.id ? null : o));
              }}
              onDrop={(e) => {
                e.preventDefault();
                dragDepth.current[folder.id] = 0;
                setOver(null);
                if (e.dataTransfer.files.length) addFiles(folder.id, e.dataTransfer.files);
              }}
            >
              <div ref={(el) => { bodies.current[folder.id] = el; }} className={styles.body}>
                <div className={styles.tab} aria-hidden="true" />
                <div className={styles.back} aria-hidden="true" />

                <div className={styles.docs}>
                  {shown.map((doc, k) => {
                    const o = k - (n - 1) / 2;
                    const style = {
                      "--x": `${o * 14}px`,
                      "--y": `${k * 9}px`,
                      "--r": `${o * 2.6}deg`,
                    } as React.CSSProperties;
                    const how = fresh[doc.id];
                    const cls = `${styles.sheet} ${how === "fade" ? styles.fresh : how === "solid" ? styles.sucked : ""}`;
                    return (
                      <SheetLink
                        key={doc.id}
                        doc={doc}
                        className={cls}
                        style={style}
                        onPointerDown={onPick(doc.id, "folder", folder.id, o * 2.6)}
                      />
                    );
                  })}
                </div>

                <button
                  type="button"
                  className={`${styles.pocket} ${refract ? styles.refract : ""}`}
                  style={refract ? ({ "--refract": `url(#${filterId})` } as React.CSSProperties) : undefined}
                  aria-label={loose.length ? `Pull every loose file into ${folder.label}` : `Add files to ${folder.label}`}
                  onClick={() => {
                    if (inFlight.current) return;
                    if (looseRef.current.length) flyIn(looseRef.current, folder.id);
                    else inputs.current[folder.id]?.click();
                  }}
                >
                  <span className={styles.gloss} aria-hidden="true" />
                  <span className={styles.engrave}>{folder.label}</span>
                  <span className={styles.count}>
                    {folder.docs.length} {folder.docs.length === 1 ? "item" : "items"}
                  </span>
                </button>

                <input
                  ref={(el) => { inputs.current[folder.id] = el; }}
                  type="file"
                  multiple
                  hidden
                  onChange={(e) => {
                    if (e.target.files) addFiles(folder.id, e.target.files);
                    e.target.value = "";
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div ref={controlsRef} className={styles.controls}>
        <button
          type="button"
          className={styles.scatter}
          onClick={scatter}
          disabled={busy || inFolders === 0}
        >
          Scatter files
        </button>
        {variant === "full" ? (
          <p className={styles.hint}>
            {loose.length
              ? "Press a folder to pull every loose file in, or pick one up and drop it on a folder."
              : "Pick up a file to carry it out, or drop files from your desktop on a folder."}
          </p>
        ) : null}
      </div>

      <div className={styles.loose}>
        {loose.map((item) => (
          <SheetLink
            key={item.doc.id}
            doc={item.doc}
            className={styles.card}
            style={{
              left: `${item.fx * 100}%`,
              top: `${item.fy * 100}%`,
              transform: `rotate(${item.r}deg) scale(${LOOSE_SCALE})`,
            }}
            onPointerDown={onPick(item.doc.id, "loose")}
            elRef={(el) => { looseEls.current[item.doc.id] = el; }}
          />
        ))}
      </div>
    </div>
  );
}

function SheetLink({
  doc,
  className,
  style,
  onPointerDown,
  elRef,
}: {
  doc: JellyDoc;
  className: string;
  style: React.CSSProperties;
  onPointerDown: (e: React.PointerEvent) => void;
  elRef?: (el: HTMLElement | null) => void;
}) {
  const shared = {
    className,
    style,
    draggable: false,
    onPointerDown,
    onDragStart: (e: React.DragEvent) => e.preventDefault(),
    "data-doc": doc.id,
  };
  return doc.url ? (
    <a
      {...shared}
      ref={elRef}
      href={doc.url}
      target="_blank"
      rel="noreferrer"
      aria-label={`Open ${doc.name}`}
    >
      <Sheet doc={doc} />
    </a>
  ) : (
    <div {...shared} ref={elRef}>
      <Sheet doc={doc} />
    </div>
  );
}

function Sheet({ doc }: { doc: JellyDoc }) {
  if (doc.kind === "image" && doc.url) {
    return (
      <span className={styles.photo}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={doc.url} alt="" draggable={false} />
      </span>
    );
  }
  if (doc.kind === "text") {
    return (
      <span className={styles.paper}>
        <span className={styles.name}>{doc.name}</span>
        <span className={styles.excerpt}>{doc.excerpt}</span>
      </span>
    );
  }
  if (doc.kind === "file") {
    return (
      <span className={styles.paper}>
        <span className={styles.name}>{doc.name}</span>
        <span className={styles.ext}>{doc.ext}</span>
      </span>
    );
  }
  return (
    <span className={styles.paper}>
      <span className={styles.lines} aria-hidden="true">
        <i style={{ width: "58%" }} />
        <i /><i /><i style={{ width: "84%" }} /><i /><i style={{ width: "66%" }} />
      </span>
    </span>
  );
}
