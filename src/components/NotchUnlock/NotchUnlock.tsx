"use client";

// Notch unlock. A lock screen with a black pill over the laptop notch.
// Press and hold the pill: the notch grows down as glossy black liquid (the
// Glossy drip from the notch drip lab, one crisp WebGL distance field), pinches
// and lets the drop fall into a lens. The lens frosts over while the camera
// warms up, thaws from the centre to show your face, then runs one of five
// scans. Then the lens is gulped back into the notch while the aura colour
// floods the page and drains into a glass orb where the lens was. Face shape
// and mood pick the aura; the first live read is kept for good.

import type { FaceLandmarker } from "@mediapipe/tasks-vision";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { closeFrame, DRIPS, type Fall, type Frame, hangFrame, startFall, stepFall } from "../NotchDrip/drips";
import { createDripRenderer } from "../NotchDrip/renderer";
import { type Face, loadLandmarker, newFace, simulate, trackFace } from "./face";
import { loadSegmenter } from "./segment";
import { clamp01, ease, lerp } from "./motion";
import AuraOrb from "./aura/AuraOrb";
import { type Aura, AURAS, auraFor, forgetAura, keepAura, keptAura, moodOf, type Reading, roundness, sliderValues } from "./aura/auras";
import { HOMES, type HomeNumber } from "./home";
import { serif } from "./home/cover-layout";
import hs from "./home/home.module.css";
import { SCANS, type ScanNumber } from "./scans";
import { PAD } from "./scans/shared";
import s from "./notch.module.css";

type Phase = "locked" | "pulling" | "opening" | "frost" | "thaw" | "scan" | "closing" | "aura";
type Shown = { aura: Aura; reading: Reading; again: boolean; live: boolean };
type Geo = { w: number; h: number; cx: number; R: number; cy: number };

const WALL = "/sandbox-posters/quiet-afternoon.jpg";
const W0 = 184; // pill width
const H0 = 32; // pill height, flush to the top edge
const M = 160; // overlay margin past the lens, room for the aura to radiate
const SIDE = 120; // drip canvas reach past the lens on each side
// the notch app's panel hangs its drop with this lens (handoff: R 120, cy H + 270),
// so the website picks the drop up in exactly the shape the real notch let go of
const appHang = (H: number) => ({ H, cyF: H + 270, R: 120 });
// where the page starts on screen, so the drop lines up with the real notch
const pageTopOnScreen = () =>
  Math.max(0, Math.min(240, Math.round(window.screenY + window.outerHeight - window.innerHeight)));
// her pick: Glossy, tuned to grow slowly, pinch fast and settle once
const DRIP = DRIPS[4];

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type Anim = {
  mode: "rest" | "hold" | "tween" | "fall";
  /** which shape k drives: hanging from the notch, or going back up */
  shape: "hang" | "close";
  k: number;
  holdFrom: number;
  holdStart: number;
  tw: { from: number; to: number; start: number; dur: number; done?: () => void };
  fall: Fall | null;
  swell: number;
  swellAmp: number;
  prev: number;
};

export default function NotchUnlock({
  scan,
  variant = "full",
  home,
  notch,
  handoff,
}: {
  scan: ScanNumber;
  variant?: "full" | "embed";
  /** one of the home directions in place of the plain headline */
  home?: HomeNumber;
  /** inside the Mac notch app: the pill is the real notch, at its real size,
   *  the page is transparent, and the cover is not drawn (the home still sets
   *  the layout and the result type) */
  notch?: { w: number; h: number };
  /** notch app only: the drop falls out of the notch and the website (open in
   *  the browser) catches it; nothing else plays here */
  handoff?: boolean;
}) {
  const W = notch?.w ?? W0;
  const H = notch?.h ?? H0;
  const meta = SCANS[scan - 1];
  const Scan = meta.Scan;

  const [phase, setPhaseState] = useState<Phase>("locked");
  const phaseRef = useRef<Phase>("locked");
  const go = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  const [geo, setGeo] = useState<Geo | null>(null);
  const geoRef = useRef<Geo | null>(null);
  // the website with the notch app running: the real notch is the pill, so the
  // drawn pill moves up out of the page and the drop arrives from the top edge
  const [bridged, setBridged] = useState(false);
  const [pageTop, setPageTop] = useState(0);
  const lift = bridged ? Math.max(H + 2, pageTop) : 0;
  const liftRef = useRef(0);
  useEffect(() => {
    liftRef.current = lift;
  }, [lift]);
  const [live, setLive] = useState(false);
  const [videoOn, setVideoOn] = useState(false);
  const [lensOn, setLensOn] = useState(false);
  const [frost, setFrost] = useState<"off" | "on" | "thaw" | "refreeze">("off");
  // the outro: the lens comes forward over the scan and frosts back over it
  const [outro, setOutro] = useState(false);
  const [opens, setOpens] = useState(0);
  const [out, setOut] = useState(false);
  const [shown, setShown] = useState<Shown | null>(null);
  const [resultOn, setResultOn] = useState(false);
  const [orbOut, setOrbOut] = useState(false);
  /** the scan's face reads, summed over its frames */
  const acc = useRef({ n: 0, ratio: 0, smile: 0, sad: 0 });

  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const mirrorRef = useRef<HTMLImageElement>(null);
  const faceElRef = useRef<HTMLDivElement>(null);

  const face = useRef<Face>(newFace());
  const stream = useRef<MediaStream | null>(null);
  const camPromise = useRef<Promise<boolean> | null>(null);
  const stopTrack = useRef<(() => void) | null>(null);
  const scanT0 = useRef(0);
  const liveRef = useRef(false);
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  const anim = useRef<Anim>({
    mode: "rest",
    shape: "hang",
    k: 0,
    holdFrom: 0,
    holdStart: 0,
    tw: { from: 0, to: 0, start: 0, dur: 1 },
    fall: null,
    swell: -1,
    swellAmp: 0,
    prev: 0,
  });

  // layout, from the stage so the embed variant works inside any box
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      // a home with its own layout puts the lens (and so the aura orb) on its orb
      const own = home ? HOMES[home - 1].layout?.(w, h) : undefined;
      const R = handoff ? 120 : own ? own.R : Math.round(Math.max(96, Math.min(150, Math.min(w, h) * 0.19)));
      // handing off: hang as far as on the website, then fall out of the window
      const cy = handoff ? Math.round(H + 270) : own ? own.cy : Math.round(Math.max(H + 72 + R, h * 0.42));
      const g = { w, h, cx: w / 2, R, cy };
      geoRef.current = g;
      setGeo(g);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [home, H, handoff]);

  // warm the face model (and the body model for the aura scans) while the
  // page sits locked; ?reset forgets the aura
  useEffect(() => {
    loadLandmarker();
    if (scan >= 11) loadSegmenter();
    if (new URLSearchParams(window.location.search).has("reset")) forgetAura();
  }, [scan]);

  const stopCamera = useCallback(() => {
    stopTrack.current?.();
    stopTrack.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    camPromise.current = null;
    const v = videoRef.current;
    if (v) v.srcObject = null;
    setVideoOn(false);
  }, []);

  const startCamera = useCallback(() => {
    if (camPromise.current) return camPromise.current;
    camPromise.current = (async () => {
      try {
        const st = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        stream.current = st;
        const v = videoRef.current;
        if (!v) return false;
        v.srcObject = st;
        await v.play();
        setVideoOn(true);
        return true;
      } catch {
        return false;
      }
    })();
    return camPromise.current;
  }, []);

  useEffect(
    () => () => {
      timers.current.forEach((t) => window.clearTimeout(t));
      stopCamera();
    },
    [stopCamera],
  );

  // the lens is in place: frost, wait for the camera, thaw, scan
  const openLens = useCallback(async () => {
    setLensOn(true);
    setOpens((n) => n + 1);
    go("frost");
    requestAnimationFrame(() => requestAnimationFrame(() => setFrost("on")));

    const ready = Promise.all([startCamera(), loadLandmarker(), wait(650)]);
    const res = await Promise.race([ready, wait(7000).then(() => null)]);
    if (phaseRef.current !== "frost") return;
    const cam = res ? res[0] : false;
    const lm = (res ? res[1] : null) as FaceLandmarker | null;
    const g = geoRef.current;
    const isLive = Boolean(cam && lm && videoRef.current && g);
    liveRef.current = isLive;
    setLive(isLive);
    face.current = newFace();
    if (isLive && lm && videoRef.current && g) {
      stopTrack.current = trackFace(videoRef.current, lm, face.current, 2 * (g.R + PAD), -PAD);
    } else {
      stopCamera();
    }
    setFrost("thaw");
    go("thaw");
    later(() => {
      if (phaseRef.current !== "thaw") return;
      scanT0.current = performance.now();
      acc.current = { n: 0, ratio: 0, smile: 0, sad: 0 };
      go("scan");
    }, 1200);
  }, [go, startCamera, stopCamera]);

  // the lens goes back up into the notch, unlocked or not
  const close = useCallback(
    (unlock: boolean) => {
      const ph = phaseRef.current;
      if (ph !== "frost" && ph !== "thaw" && ph !== "scan") return;
      go("closing");
      if (!unlock) setOut(true);
      // the read is taken now, but shown only once the drop is back in the notch
      let result: Shown | null = null;
      if (unlock) {
        // the read: the first live one sticks, so a redo lands on the same aura
        const c = acc.current;
        const isLive = liveRef.current && c.n > 0;
        const fresh: Reading = isLive
          ? { round: roundness(c.ratio / c.n), mood: moodOf(c.smile / c.n, c.sad / c.n) }
          : { round: Math.random(), mood: Math.random() };
        const kept = isLive ? keptAura() : null;
        if (kept) {
          result = { aura: AURAS.find((x) => x.n === kept.n) ?? auraFor(kept.reading), reading: kept.reading, again: true, live: true };
        } else {
          const aura = auraFor(fresh);
          if (isLive) keepAura({ n: aura.n, reading: fresh, at: Date.now() });
          result = { aura, reading: fresh, again: false, live: isLive };
        }
      }
      if (unlock) {
        // the outro is the entrance backwards: the lens slowly frosts back
        // over from the rim while the scan fades under it, the glossy drop
        // shows through the frost, the frost clears off it, and the drop
        // rises back into the notch
        const a = anim.current;
        a.shape = "close";
        a.k = 1;
        a.mode = "rest";
        setOutro(true);
        setFrost("refreeze");
        later(() => {
          setOut(true);
          stopCamera();
          // the orb mounts now: its opening beat of stillness (1.3 s) covers
          // the frost clearing and the drop rising home, so its colour
          // arrives just as the drop is back, no gap
          setShown(result);
          setOrbOut(false);
          setResultOn(false);
        }, 1500);
        later(() => setFrost("off"), 1700);
        later(() => {
          // the scan layer stays faded out until the drop is home
          setLensOn(false);
          a.mode = "tween";
          a.tw = {
            from: 1,
            to: 0,
            start: performance.now(),
            dur: 700,
            done: () => {
              a.shape = "hang";
              a.k = 0;
              // a passed scan gives the notch one small swell, no check mark
              a.swell = performance.now();
              a.swellAmp = 18;
              setOutro(false);
              setOut(false);
              go("aura");
            },
          };
        }, 2000);
        return;
      }
      later(() => {
        const a = anim.current;
        setLensOn(false);
        setFrost("off");
        setOut(false);
        stopCamera();
        a.shape = "close";
        a.k = 1;
        a.mode = "tween";
        a.tw = {
          from: 1,
          to: 0,
          start: performance.now(),
          dur: 450,
          done: () => {
            a.shape = "hang";
            a.k = 0;
            go("locked");
          },
        };
      }, 170);
    },
    [go, stopCamera],
  );

  // the neck lets go at its pinch: the stub recoils, the drop falls
  const commit = useCallback((fromApp = false) => {
    const a = anim.current;
    const g = geoRef.current;
    if (!g) return;
    a.fall = startFall(DRIP, fromApp ? appHang(H) : { H, cyF: handoff ? g.h + g.R + 80 : g.cy + liftRef.current, R: g.R });
    a.k = 1;
    a.mode = "fall";
    a.swell = performance.now();
    a.swellAmp = 8;
    go("opening");
    if (handoff) {
      const w = window as unknown as { webkit?: { messageHandlers?: { vibe?: { postMessage: (m: unknown) => void } } } };
      w.webkit?.messageHandlers?.vibe?.postMessage({ drop: true });
    }
  }, [go, H, handoff]);

  // one frame loop draws the notch and its drip. The drop stays drawn under
  // the lens, so the glossy black shows through whenever the lens is empty.
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const gl = createDripRenderer(cv);
    if (!gl) return;
    let raf = 0;
    let drawn = "";
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const g = geoRef.current;
      const a = anim.current;
      if (!g) return;
      // on the website with the notch app, the pill sits above the page
      // (the real notch is the pill), so everything is drawn lift px lower
      const L = { H, cyF: g.cy + liftRef.current, R: g.R };
      // handing off, the fall and its recoil go out of the window
      const Lf = handoff ? { H, cyF: g.h + g.R + 80, R: g.R } : L;

      const dt = Math.min(0.05, (now - (a.prev || now)) / 1000);
      a.prev = now;

      if (a.mode === "hold") {
        a.k = Math.min(1, a.holdFrom + (now - a.holdStart) / DRIP.holdMs);
        if (a.k >= 1 && phaseRef.current === "pulling") commit();
      } else if (a.mode === "tween") {
        const u = clamp01((now - a.tw.start) / a.tw.dur);
        a.k = lerp(a.tw.from, a.tw.to, ease(u));
        if (u >= 1) {
          a.mode = "rest";
          const d = a.tw.done;
          a.tw.done = undefined;
          d?.();
        }
      }

      if (phaseRef.current === "scan" && !liveRef.current) {
        simulate(face.current, scan, (now - scanT0.current) / 1000);
      }
      if (phaseRef.current === "scan" && liveRef.current && face.current.present && face.current.ratio > 0) {
        const c = acc.current;
        c.n++;
        c.ratio += face.current.ratio;
        c.smile += face.current.smile;
        c.sad += face.current.sad;
      }

      let f: Frame;
      if (a.mode === "fall" && a.fall) {
        // sub-steps keep the springs stable on slow frames
        const n = Math.max(1, Math.ceil(dt / (1 / 120)));
        let out = stepFall(a.fall, DRIP, Lf, dt / n);
        for (let i = 1; i < n && !out.settled; i++) out = stepFall(a.fall, DRIP, Lf, dt / n);
        f = out.frame;
        if (handoff) {
          // the website draws the drop from the moment it lets go: only the stub
          // springing back stays here, so nothing is cut at the panel's edge
          const y0 = a.fall.y0;
          f = { ...f, rx: 0, ry: 0, segs: f.segs.filter((sg) => sg[0] === y0) };
        }
        if (out.settled) {
          a.fall = null;
          a.mode = "rest";
          if (handoff) {
            a.shape = "hang";
            a.k = 0;
            f = hangFrame(DRIP, 0, L);
            go("locked");
          } else {
            a.shape = "close";
            a.k = 1;
            f = closeFrame(DRIP, 1, Lf);
            openLens();
          }
        }
      } else if (a.shape === "close") {
        f = closeFrame(DRIP, a.k, Lf);
      } else {
        f = hangFrame(DRIP, a.k, L);
      }

      let sw = 0;
      if (a.swell >= 0) {
        const t = (now - a.swell) / 1000;
        sw = t < 0.14 ? ease(t / 0.14) : 1 - ease((t - 0.14) / 0.3);
        if (t > 0.44) a.swell = -1;
      }
      const half = W / 2 + (a.mode === "hold" ? 5 * a.k : 0) + (a.swellAmp / 2) * sw;

      // sleep when nothing moves
      const cw = Math.min(g.w, 2 * (g.R + SIDE));
      const ch = Math.min(g.h + liftRef.current, g.cy + g.R + SIDE + liftRef.current);
      const key = `${a.mode}:${a.shape}:${a.k}:${half}:${cw}x${ch}`;
      if (a.mode === "rest" && a.swell < 0 && key === drawn) return;
      drawn = key;
      gl.draw({ frame: f, cx: g.cx, H, half, x0: g.cx - cw / 2, w: cw, h: ch, gloss: DRIP.gloss });
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [commit, openLens, scan, W, H, handoff, go]);

  // Escape backs out of a scan, and in the notch app puts the orb away
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (notch && phaseRef.current === "aura") {
        // the same as a new hold's clear: the orb and its words go
        setOrbOut(true);
        setResultOn(false);
        window.setTimeout(() => {
          setShown(null);
          setOrbOut(false);
        }, 220);
        go("locked");
      } else close(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, notch, go]);

  // a new hold clears the orb first
  const clearAura = () => {
    if (phaseRef.current !== "aura") return;
    setOrbOut(true);
    setResultOn(false);
    later(() => {
      setShown(null);
      setOrbOut(false);
    }, 220);
    go("locked");
  };

  // tell the notch app when the page needs the mouse, so the rest of the
  // screen stays clickable while it is idle
  useEffect(() => {
    if (!notch) return;
    const w = window as unknown as { webkit?: { messageHandlers?: { vibe?: { postMessage: (m: unknown) => void } } } };
    w.webkit?.messageHandlers?.vibe?.postMessage({ active: phase !== "locked" });
  }, [notch, phase]);

  // the website listens for the notch app on this Mac. Holding the real notch
  // warms the camera; when the drop leaves the notch it lands here, and the
  // rest (frost, scan, orb) plays on the page as usual. Without the app,
  // nothing changes, and the page never knocks on the app's door: it only
  // listens once the app has opened it (?app=1, remembered on this browser).
  useEffect(() => {
    if (notch) return;
    let ws: WebSocket | null = null;
    let closed = false;
    const putAway = () => {
      if (phaseRef.current !== "aura") return;
      setOrbOut(true);
      setResultOn(false);
      window.setTimeout(() => {
        setShown(null);
        setOrbOut(false);
      }, 220);
      go("locked");
    };
    const drop = () => {
      putAway();
      startCamera();
      if (phaseRef.current !== "locked") return;
      // from the app, the drop carries on from where the real notch let go of it,
      // measured now in case the window moved since it connected
      if (ws) {
        const top = pageTopOnScreen();
        liftRef.current = Math.max(H + 2, top);
        setPageTop(top);
      }
      commit(!!ws);
    };
    const connect = () => {
      if (closed || ws) return;
      try {
        ws = new WebSocket("ws://localhost:7531");
      } catch {
        return;
      }
      ws.onopen = () => {
        setPageTop(pageTopOnScreen());
        setBridged(true);
      };
      ws.onclose = () => {
        ws = null;
        setBridged(false);
      };
      ws.onmessage = (ev) => {
        let m: { type?: string } = {};
        try {
          m = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        if (m.type === "hold") {
          putAway();
          startCamera();
        } else if (m.type === "drop") drop();
        else if (m.type === "cancel" && phaseRef.current === "locked") stopCamera();
      };
    };
    const q = new URLSearchParams(window.location.search);
    if (q.get("app") === "1") {
      window.localStorage.setItem("ora-app", "1");
      q.delete("app");
      window.history.replaceState(null, "", window.location.pathname + (q.size ? `?${q}` : ""));
    }
    const withApp = window.localStorage.getItem("ora-app") === "1";
    const again = () => connect();
    if (withApp) {
      connect();
      window.addEventListener("focus", again);
      document.addEventListener("visibilitychange", again);
    }
    // opened by the notch app for a drop
    if (q.get("drop") === "1") {
      q.delete("drop");
      window.history.replaceState(null, "", window.location.pathname + (q.size ? `?${q}` : ""));
      window.setTimeout(drop, 1400);
    }
    return () => {
      closed = true;
      window.removeEventListener("focus", again);
      document.removeEventListener("visibilitychange", again);
      ws?.close();
    };
  }, [notch, commit, startCamera, stopCamera, go, H]);

  const onDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    clearAura();
    if (phaseRef.current !== "locked") return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // a synthetic pointer has nothing to capture
    }
    if (!handoff) startCamera();
    const a = anim.current;
    a.shape = "hang";
    a.holdFrom = a.k;
    a.holdStart = performance.now();
    a.mode = "hold";
    go("pulling");
  };

  const onUp = () => {
    if (phaseRef.current !== "pulling") return;
    const a = anim.current;
    a.mode = "tween";
    a.tw = {
      from: a.k,
      to: 0,
      start: performance.now(),
      dur: 260,
      done: () => {
        if (phaseRef.current === "pulling") go("locked");
      },
    };
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    clearAura();
    if (phaseRef.current === "locked") {
      if (!handoff) startCamera();
      go("pulling");
      commit();
    }
  };

  const homeLayout = home ? HOMES[home - 1].layout : undefined;
  const poster = geo && homeLayout ? homeLayout(geo.w, geo.h) : null;
  // on the cover the colour fills the clear orb itself: same spot, same size
  const orbR = geo ? (poster ? geo.R : Math.round(geo.R * 1.1)) : 0;
  const lensStyle = geo
    ? ({ left: geo.cx - geo.R, top: geo.cy - geo.R, width: 2 * geo.R, height: 2 * geo.R, "--R": `${geo.R}px` } as React.CSSProperties)
    : undefined;

  return (
    <div
      ref={stageRef}
      className={`${s.stage} ${variant === "full" ? s.full : s.embed}`}
      data-notch={Boolean(notch)}
      onPointerDown={(e) => {
        // in the notch app, a press anywhere off the notch puts the orb away
        if (notch && e.target === e.currentTarget) clearAura();
      }}
    >
      {geo && shown && (
        <AuraOrb
          key={`${shown.aura.n}-${opens}`}
          palette={shown.aura.palette}
          cx={geo.cx}
          cy={geo.cy}
          R={orbR}
          out={orbOut}
          className={s.auraCanvas}
          onSettled={() => setResultOn(true)}
        />
      )}
      {geo &&
        home &&
        !notch &&
        (() => {
          const Home = HOMES[home - 1].Home;
          return <Home show={phase === "locked" && !shown} w={geo.w} h={geo.h} cx={geo.cx} cy={geo.cy} />;
        })()}
      <canvas
        ref={canvasRef}
        className={s.canvas}
        style={
          geo
            ? {
                left: geo.cx - Math.min(geo.w, 2 * (geo.R + SIDE)) / 2,
                top: -lift,
                width: Math.min(geo.w, 2 * (geo.R + SIDE)),
                height: Math.min(geo.h + lift, geo.cy + geo.R + SIDE + lift),
              }
            : { width: 0, height: 0 }
        }
      />

      {geo && (
        <>
          <h1 className={s.line} data-show={phase === "locked" && !shown && !home && !notch} style={{ top: geo.cy }}>
            you need a vibe check real quick.
          </h1>

          <div className={s.lens} data-on={lensOn} data-out={out} data-front={outro} style={lensStyle}>
            <div ref={faceElRef} className={s.face} style={{ inset: -PAD }}>
              <video ref={videoRef} className={s.video} data-show={videoOn && lensOn} playsInline muted />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img ref={mirrorRef} src={WALL} alt="" className={s.mirror} data-show={lensOn && !live && phase !== "frost"} draggable={false} />
            </div>
            <div key={opens} className={s.frost} data-state={frost} />
          </div>

          {/* the aura looks mount during the thaw, hidden and waiting, so their
              model, shader and first outline are ready when the scan shows */}
          {(phase === "scan" || phase === "closing" || (phase === "thaw" && scan >= 12)) && (
            <div
              className={s.overlayWrap}
              data-out={out}
              data-wait={phase === "thaw"}
              data-fade={outro}
              style={{ left: geo.cx - geo.R - M, top: geo.cy - geo.R - M, width: 2 * (geo.R + M), height: 2 * (geo.R + M) }}
            >
              <Scan
                faceRef={face}
                R={geo.R}
                M={M}
                live={live}
                videoRef={videoRef}
                mirrorRef={mirrorRef}
                faceElRef={faceElRef}
                onDone={() => close(true)}
                onCancel={() => close(false)}
                armed={phase !== "thaw"}
              />
            </div>
          )}

          <div className={s.caption} data-show={phase === "scan"} style={{ top: geo.cy + geo.R + 32 }}>
            <p>{meta.caption}</p>
            {!live && <p className={s.sub}>Camera off, playing a preview</p>}
          </div>

          <button
            type="button"
            className={s.pillHit}
            style={{ width: W + 24, display: bridged ? "none" : undefined }}
            aria-label="Hold for a vibe check with your face"
            onPointerDown={onDown}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onKeyDown={onKeyDown}
          >
          </button>

          {shown && poster && (
            <>
              {/* the poster again, now with their colour: "Ora." becomes "Red" */}
              <h2 className={`${serif.className} ${hs.coverWord} ${s.posterIn}`} data-show={resultOn} style={{ top: poster.wordTop, fontSize: poster.word }}>
                {shown.aura.name.split(",")[0]}
              </h2>
              <div
                className={`${serif.className} ${s.posterResult} ${s.posterIn}`}
                data-show={resultOn}
                style={{
                  // Instrument Serif: the baseline sits 0.84em into the word's
                  // box and g and p hang 0.22em under it, so a word with a
                  // descender pushes the line down to clear it
                  top: /[gjpqy]/.test(shown.aura.name.split(",")[0])
                    ? poster.wordTop + Math.round(poster.word * 1.06) + Math.round(poster.tag * 0.5)
                    : poster.baseline + Math.round(poster.tag * 0.9),
                  fontSize: poster.tag,
                }}
              >
                <p className={s.posterLine}>
                  {(() => {
                    const trait = shown.aura.name.split(",")[1]?.trim() ?? "";
                    return `${trait.charAt(0).toUpperCase()}${trait.slice(1)}. ${shown.aura.line}`;
                  })()}
                </p>
                <div className={s.meters}>
                  {shown.aura.sliders.map(([l, r], i) => (
                    <Meter key={l} left={l} right={r} v={sliderValues(shown.reading)[i]} />
                  ))}
                </div>
                {shown.again && <p className={s.note}>Your aura won&apos;t change</p>}
              </div>
            </>
          )}

          {shown && !poster && (
            <div className={s.result} data-show={resultOn} style={{ top: geo.cy + orbR + 40 }}>
              <h2 className={s.auraName}>{shown.aura.name}</h2>
              <p className={s.auraLine}>{shown.aura.line}</p>
              <div className={s.meters}>
                {shown.aura.sliders.map(([l, r], i) => (
                  <Meter key={l} left={l} right={r} v={sliderValues(shown.reading)[i]} />
                ))}
              </div>
              {shown.again && <p className={s.note}>Your aura won&apos;t change</p>}
            </div>
          )}

          <p className={s.hint} data-show={phase === "locked" && !shown && !notch && !(home && HOMES[home - 1].ownsHint)}>
            Press and hold the notch
          </p>
        </>
      )}
    </div>
  );
}

/** one read on a hairline: where this face sat between two ends */
function Meter({ left, right, v }: { left: string; right: string; v: number }) {
  return (
    <div className={s.meter}>
      <span>{left}</span>
      <span className={s.track}>
        <span className={s.dot} style={{ left: `${Math.round(v * 100)}%` }} />
      </span>
      <span>{right}</span>
    </div>
  );
}
