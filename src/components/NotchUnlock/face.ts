"use client";

// Face tracking for the notch unlock. MediaPipe Face Landmarker runs on the
// laptop (wasm served from /notch-unlock/wasm); no frame leaves the device.
// Everything is written into one mutable Face object the scans read each frame,
// already mapped into lens pixels and mirrored, so "left" means screen left.

import type { FaceLandmarker } from "@mediapipe/tasks-vision";

const MODEL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const WASM = "/notch-unlock/wasm";

export type Pt = { x: number; y: number };

export type Face = {
  present: boolean;
  /** landmarks in lens pixels (0..2R), mirrored; null without a camera */
  pts: Pt[] | null;
  /** nose offset from the face centre, calibrated to the first frames */
  turn: Pt;
  /** head roll in degrees, clockwise positive on screen */
  roll: number;
  smile: number;
  /** frown plus raised inner brows, 0..1, for the aura read */
  sad: number;
  /** face width over height, cheek to cheek over forehead to chin */
  ratio: number;
  blinkL: number;
  blinkR: number;
};

export const newFace = (): Face => ({
  present: false,
  pts: null,
  turn: { x: 0, y: 0 },
  roll: 0,
  smile: 0,
  sad: 0,
  ratio: 0,
  blinkL: 0,
  blinkR: 0,
});

type Vision = typeof import("@mediapipe/tasks-vision");
let vision: Vision | null = null;
let pending: Promise<FaceLandmarker | null> | null = null;

export function visionModule() {
  return vision;
}

export function loadLandmarker() {
  if (!pending) {
    pending = (async () => {
      try {
        const v = await import("@mediapipe/tasks-vision");
        vision = v;
        const files = await v.FilesetResolver.forVisionTasks(WASM);
        const make = (delegate: "GPU" | "CPU") =>
          v.FaceLandmarker.createFromOptions(files, {
            baseOptions: { modelAssetPath: MODEL, delegate },
            runningMode: "VIDEO",
            numFaces: 1,
            outputFaceBlendshapes: true,
          });
        try {
          return await make("GPU");
        } catch {
          return await make("CPU");
        }
      } catch (e) {
        console.warn("[notch-unlock] face model unavailable", e);
        return null;
      }
    })();
  }
  return pending;
}

/** runs the landmarker on every new video frame; returns a stop function.
 *  size is the square the video covers; offset shifts points into lens pixels */
export function trackFace(video: HTMLVideoElement, lm: FaceLandmarker, face: Face, size: number, offset = 0) {
  let raf = 0;
  let last = -1;
  const base = { x: 0, y: 0, n: 0 };

  const tick = () => {
    raf = requestAnimationFrame(tick);
    if (video.readyState < 2 || video.currentTime === last) return;
    last = video.currentTime;
    let res;
    try {
      res = lm.detectForVideo(video, performance.now());
    } catch {
      return;
    }
    const L = res.faceLandmarks?.[0];
    if (!L) {
      face.present = false;
      return;
    }
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const k = Math.max(size / vw, size / vh);
    const dw = vw * k;
    const dh = vh * k;
    const ox = (size - dw) / 2;
    const oy = (size - dh) / 2;
    const P = L.map((p) => ({ x: ox + (1 - p.x) * dw + offset, y: oy + p.y * dh + offset }));
    face.pts = P;
    face.present = true;

    const nose = P[1];
    const l = P[234];
    const r = P[454];
    const f = P[10];
    const c = P[152];
    const w = Math.hypot(r.x - l.x, r.y - l.y) || 1;
    const h = Math.hypot(c.x - f.x, c.y - f.y) || 1;
    face.ratio = w / h;
    const rx = (nose.x - (l.x + r.x) / 2) / w;
    const ry = (nose.y - (f.y + c.y) / 2) / h;
    if (base.n < 12) {
      base.x += rx;
      base.y += ry;
      base.n++;
    }
    face.turn = { x: rx - base.x / base.n, y: ry - base.y / base.n };

    const a = P[33];
    const b = P[263];
    const [e1, e2] = a.x < b.x ? [a, b] : [b, a];
    face.roll = (Math.atan2(e2.y - e1.y, e2.x - e1.x) * 180) / Math.PI;

    const cats = res.faceBlendshapes?.[0]?.categories;
    if (cats) {
      const g = (n: string) => cats.find((x) => x.categoryName === n)?.score ?? 0;
      face.smile = (g("mouthSmileLeft") + g("mouthSmileRight")) / 2;
      const frown = (g("mouthFrownLeft") + g("mouthFrownRight")) / 2;
      face.sad = Math.min(1, frown * 1.4 + g("browInnerUp") * 0.6 + g("mouthPucker") * 0.2);
      face.blinkL = g("eyeBlinkLeft");
      face.blinkR = g("eyeBlinkRight");
    }
  };

  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}

/** camera off: a stand-in face so every scan still plays through */
export function simulate(face: Face, scan: number, t: number) {
  face.present = t > 0.4;
  face.pts = null;
  const k = Math.min(1, Math.max(0, (t - 0.5) / 0.5));
  const a = t * 1.3 - Math.PI / 2;
  face.turn = { x: Math.cos(a) * 0.16 * k, y: Math.sin(a) * 0.16 * k };
  face.smile = scan === 3 ? Math.min(1, Math.max(0, (t - 1.2) / 1.2)) : 0.05;
  face.roll = 16 * Math.sin(t * 2.4) * Math.exp(-t / 1.4);
  face.blinkL = 0;
  face.blinkR = 0;
}
