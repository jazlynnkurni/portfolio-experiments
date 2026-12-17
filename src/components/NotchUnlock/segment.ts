"use client";

// Body tracking for the aura scan: MediaPipe's selfie segmenter finds the
// person in each camera frame, on the laptop (no frame leaves the device).
// The mask comes back in camera pixels, unmirrored, the same space as the
// camera texture, so a shader samples it with the camera's own coordinates.

import type { ImageSegmenter } from "@mediapipe/tasks-vision";

const MODEL =
  "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite";
const WASM = "/notch-unlock/wasm";

let pending: Promise<ImageSegmenter | null> | null = null;

export function loadSegmenter() {
  if (!pending) {
    pending = (async () => {
      try {
        const v = await import("@mediapipe/tasks-vision");
        const files = await v.FilesetResolver.forVisionTasks(WASM);
        return await v.ImageSegmenter.createFromOptions(files, {
          baseOptions: { modelAssetPath: MODEL, delegate: "CPU" },
          runningMode: "VIDEO",
          outputConfidenceMasks: true,
          outputCategoryMask: false,
        });
      } catch (e) {
        console.warn("[notch-unlock] body model unavailable", e);
        return null;
      }
    })();
  }
  return pending;
}

export type BodyMask = { data: Uint8Array; w: number; h: number; stamp: number };

/** the person mask for this video frame as 0..255, or null if not ready */
export function segmentFrame(seg: ImageSegmenter, video: HTMLVideoElement, now: number, into: BodyMask | null): BodyMask | null {
  if (video.readyState < 2 || !video.videoWidth) return into;
  const res = seg.segmentForVideo(video, now);
  const m = res.confidenceMasks?.[0];
  if (!m) return into;
  const f = m.getAsFloat32Array();
  const n = m.width * m.height;
  const out = into && into.data.length === n ? into : { data: new Uint8Array(n), w: m.width, h: m.height, stamp: 0 };
  for (let i = 0; i < n; i++) out.data[i] = Math.max(0, Math.min(255, Math.round(f[i] * 255)));
  out.w = m.width;
  out.h = m.height;
  out.stamp = now;
  res.close();
  return out;
}
