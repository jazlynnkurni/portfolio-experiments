import type { Voice } from "./materials";

/**
 * Collision sounds, synthesised per material with Web Audio. No samples.
 * The context starts on the first pointer press (browsers require a gesture).
 */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let muted = false;
let live = 0;

export function unlockAudio() {
  if (typeof window === "undefined") return;
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.7;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") void ctx.resume();
}

export function setMuted(m: boolean) {
  muted = m;
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.7, ctx.currentTime, 0.02);
}

const env = (g: GainNode, t: number, peak: number, attack: number, decay: number) => {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
};

function tone(freq: number, peak: number, decay: number, t: number, type: OscillatorType = "sine", bendTo?: number, bendTime = 0.08) {
  const o = ctx!.createOscillator();
  const g = ctx!.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (bendTo) o.frequency.exponentialRampToValueAtTime(bendTo, t + bendTime);
  env(g, t, peak, 0.002, decay);
  o.connect(g).connect(master!);
  o.start(t);
  o.stop(t + decay + 0.05);
}

function noise(peak: number, decay: number, t: number, filter: BiquadFilterType, freq: number, q = 1) {
  const s = ctx!.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx!.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx!.createGain();
  env(g, t, peak, 0.002, decay);
  s.connect(f).connect(g).connect(master!);
  s.start(t, Math.random() * 0.3);
  s.stop(t + decay + 0.05);
}

const bell = (base: number, ratios: number[], peak: number, decay: number, t: number) =>
  ratios.forEach((r, i) => tone(base * r, peak / (i + 1.4), decay / (1 + i * 0.5), t));

/** intensity 0..1 */
export function playImpact(voice: Voice, intensity: number) {
  if (!ctx || !master || muted || ctx.state !== "running") return;
  if (live > 14) return;
  live++;
  setTimeout(() => live--, 250);
  const t = ctx.currentTime + 0.001;
  const k = Math.min(1, Math.max(0, intensity));
  const v = 0.08 + k * 0.5;
  const j = 0.94 + Math.random() * 0.12;
  switch (voice) {
    case "soft":
      noise(v * 0.5, 0.06 + k * 0.05, t, "lowpass", 380 + k * 500);
      tone(70 * j, v * 0.25, 0.06, t);
      break;
    case "rubber":
      tone(210 * j, v * 0.8, 0.14, t, "sine", 95 * j, 0.09);
      noise(v * 0.12, 0.03, t, "bandpass", 2400, 3);
      break;
    case "inflate":
      tone(260 * j, v * 0.6, 0.12, t, "sine", 160 * j, 0.06);
      noise(v * 0.35, 0.07, t, "bandpass", 420 * j, 5);
      break;
    case "jelly":
      tone(120 * j, v * 0.7, 0.16, t, "sine", 240 * j, 0.05);
      tone(240 * j, v * 0.25, 0.1, t + 0.04, "sine", 140 * j, 0.06);
      break;
    case "plastic":
      tone(620 * j, v * 0.35, 0.05, t, "triangle");
      noise(v * 0.3, 0.035, t, "bandpass", 1800, 2);
      break;
    case "metal":
      bell(480 * j, [1, 2.76, 5.4, 8.93], v * 0.55, 0.5 + k * 0.6, t);
      noise(v * 0.2, 0.02, t, "highpass", 3000);
      break;
    case "liquid":
      tone(300 * j, v * 0.5, 0.35, t, "sine", 180 * j, 0.25);
      bell(620 * j, [1, 2.4], v * 0.2, 0.3, t);
      break;
    case "wire":
      for (let i = 0; i < 3; i++) bell((900 + Math.random() * 700) * j, [1, 2.3, 3.9], v * 0.28, 0.22, t + i * 0.018 + Math.random() * 0.01);
      break;
    case "ceramic":
      bell(1350 * j, [1, 2.43, 4.1], v * 0.45, 0.22 + k * 0.1, t);
      noise(v * 0.3, 0.018, t, "highpass", 2500);
      break;
    case "glass":
      bell(1900 * j, [1, 2.7, 5.1], v * 0.4, 0.45, t);
      break;
    case "resin":
      bell(980 * j, [1, 2.2], v * 0.35, 0.12, t);
      noise(v * 0.18, 0.02, t, "bandpass", 3200, 2);
      break;
    case "stone":
      noise(v * 0.6, 0.05, t, "bandpass", 1100 * j, 1.5);
      tone(95 * j, v * 0.4, 0.06, t);
      break;
    case "wood":
      tone(430 * j, v * 0.55, 0.07, t);
      noise(v * 0.35, 0.03, t, "bandpass", 900 * j, 3);
      break;
    case "clay":
      noise(v * 0.5, 0.05, t, "lowpass", 300);
      tone(64 * j, v * 0.45, 0.08, t);
      break;
  }
}
