// The city's sound, synthesized in Web Audio: nothing is downloaded and
// nothing loops audibly. Mixed to the Jaz session's spec, in two planes:
//
// FAR, Manhattan across the river (1.5 to 2 km away): only what carries over
// water, dark, wet and soft. A brown-noise hum, traffic swells, plenty of car
// horns (it is New York), and now and then an ambulance.
// NEAR, our own waterfront promenade: dry and sparse. Now and then someone
// walks past, and about one in three is talking.
//
// Levels are relative to the hum (0 dB). Timing is random, never periodic, and
// leaves real quiet stretches. setBusy() makes the city busier or calmer with
// the time of day, smoothed so dragging the slider never jumps the sound.

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const db = (d: number) => Math.pow(10, d / 20);

const HUM = 0.20;   // the reference level, 0 dB

function noiseBuffer(ctx: AudioContext, seconds: number, brown: boolean) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else d[i] = w;
    }
  }
  return buf;
}

// a dark, long reverb for the far city: decaying filtered noise as the impulse
function darkImpulse(ctx: AudioContext, seconds: number) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      lp += 0.08 * ((Math.random() * 2 - 1) - lp);           // darkened noise
      d[i] = lp * Math.pow(1 - i / len, 2.4);
    }
  }
  return buf;
}

export type City = {
  stop: () => void;
  setBusy: (b: number) => void;   // 0 late night, 1 evening rush
  pause: () => void;
  resume: () => void;
};

export function startCity(ctx: AudioContext): City {
  const timers: number[] = [];
  const later = (ms: number, fn: () => void) => {
    timers.push(window.setTimeout(fn, ms));
  };
  let alive = true;
  let busy = 0.5;

  // ---- master: quiet (peaks around -18 dBFS), gentle 2:1 compression, a limiter
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -24;
  comp.ratio.value = 2;
  comp.knee.value = 12;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -18;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.1;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, ctx.currentTime);
  master.gain.exponentialRampToValueAtTime(0.40, ctx.currentTime + 2.5);   // fade in from her first gesture; peaks near -18 dBFS
  master.connect(comp).connect(limiter).connect(ctx.destination);

  // ---- the far plane: everything across the river is dark and wet
  const farBus = ctx.createGain();
  farBus.connect(master);
  const farVerb = ctx.createConvolver();
  farVerb.buffer = darkImpulse(ctx, 2.2);
  const farWet = ctx.createGain();
  farWet.gain.value = 0.6;
  farVerb.connect(farWet).connect(master);

  // ---- the near plane: dry, with a short 45 ms slap off the promenade
  const nearBus = ctx.createGain();
  nearBus.connect(master);
  const slap = ctx.createDelay(0.2);
  slap.delayTime.value = 0.045;
  const slapGain = ctx.createGain();
  slapGain.gain.value = 0.18;
  nearBus.connect(slap).connect(slapGain).connect(master);

  const white = noiseBuffer(ctx, 4, false);
  const brown = noiseBuffer(ctx, 6, true);

  // ---- hum, 0 dB: brown noise under 450 Hz, its level drifting ±1.5 dB over 10 to 20 s
  const humGain = ctx.createGain();
  humGain.gain.value = HUM;
  {
    const src = ctx.createBufferSource();
    src.buffer = brown;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 450;
    src.connect(lp).connect(humGain).connect(farBus);
    src.start();
    const drift = () => {
      if (!alive) return;
      const target = HUM * db(rand(-1.5, 1.5)) * db(2.5 * busy);        // busier city, louder roar
      humGain.gain.setTargetAtTime(target, ctx.currentTime, rand(3, 6));
      later(rand(10000, 20000), drift);
    };
    drift();
  }

  // ---- traffic swells, peaking -6 to -4 dB: low-passed, slow, panning across ±0.5
  const car = () => {
    if (!alive) return;
    const now = ctx.currentTime;
    const dur = rand(4, 10);
    const src = ctx.createBufferSource();
    src.buffer = white;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(rand(1000, 1200), now);
    lp.frequency.linearRampToValueAtTime(rand(850, 950), now + dur);    // a slight drop as it passes
    const g = ctx.createGain();
    const peak = HUM * db(rand(-6, -4)) * 0.5;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + dur * rand(0.4, 0.6));
    g.gain.linearRampToValueAtTime(0.0001, now + dur);
    const pan = ctx.createStereoPanner();
    const dir = Math.random() < 0.5 ? -1 : 1;
    pan.pan.setValueAtTime(-0.5 * dir, now);
    pan.pan.linearRampToValueAtTime(0.5 * dir, now + dur);
    src.connect(lp).connect(g).connect(pan).connect(farBus);
    src.start(now, Math.random() * 3);
    src.stop(now + dur + 0.1);
    // one or two overlapping; more of them when the city is busy
    later(rand(2500, 7000) * (1.6 - 0.9 * busy), car);
  };

  // ---- horns, -12 to -9 dB: low two-tone pairs, far and mostly wet
  let lastBase = 0;
  const hornHit = (when: number, len: number) => {
    let base = rand(400, 500) * rand(0.92, 1.08);
    if (Math.abs(base - lastBase) < 0.05 * base) base *= Math.random() < 0.5 ? 0.9 : 1.1;   // never the same car twice in a row
    lastBase = base;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 250;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1800;
    const pan = ctx.createStereoPanner();
    pan.pan.value = rand(-0.6, 0.6);
    const g = ctx.createGain();
    const vol = HUM * db(rand(-9, -5)) * 0.35;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.012);                  // fast attack
    g.gain.setValueAtTime(vol * rand(0.85, 1.0), when + len);
    g.gain.linearRampToValueAtTime(0.0001, when + len + rand(0.05, 0.11));   // short, slightly uneven release
    g.connect(hp).connect(lp).connect(pan);
    pan.connect(farBus);
    pan.connect(farVerb);
    for (const ratio of [1, rand(1.19, 1.26)]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = base * ratio;
      o.detune.value = rand(-10, 10);
      o.connect(g);
      o.start(when);
      o.stop(when + len + 0.15);
    }
  };
  const horns = () => {
    if (!alive) return;
    const now = ctx.currentTime;
    const r = Math.random();
    let quiet = rand(2500, 9000);                                      // it's New York: someone is always honking
    if (r < 0.10) {
      hornHit(now, rand(1.0, 1.5));                                    // a long lean on the horn
    } else if (r < 0.38) {
      const n = Math.floor(rand(2, 6));                                // a jam: a few horns answering each other
      for (let i = 0; i < n; i++) hornHit(now + rand(0, 3), rand(0.15, 0.35));
      quiet = rand(7000, 15000);
    } else if (r < 0.48) {
      const t1 = rand(0.15, 0.3);
      hornHit(now, t1);                                                 // a double tap
      hornHit(now + t1 + rand(0.08, 0.16), rand(0.15, 0.3));
    } else {
      hornHit(now, rand(0.15, 0.35));                                   // a single tap
    }
    later(quiet * (1.7 - 1.0 * busy), horns);
  };

  // ---- an ambulance now and then: a US siren crossing far off, wailing (a slow
  // sweep up and down), sometimes switching to a fast yelp, fading in and out
  // as it passes, its pitch dropping a little as it goes by
  const ambulance = () => {
    if (!alive) return;
    const now = ctx.currentTime + 0.05;
    const dur = rand(12, 20);
    const steps = Math.floor(dur * 120);
    const curve = new Float32Array(steps);
    const wailPeriod = rand(3.6, 4.6);
    const yelpAt = Math.random() < 0.6 ? rand(0.35, 0.65) * dur : dur + 1;
    const lo = rand(640, 720), hi = rand(1280, 1420);
    for (let i = 0; i < steps; i++) {
      const tt = (i / steps) * dur;
      const yelping = tt > yelpAt && tt < yelpAt + rand(2.5, 4.0);
      const ph = yelping ? (tt * 3.4) % 1 : (tt / wailPeriod) % 1;
      const sweep = yelping ? ph : 0.5 - 0.5 * Math.cos(ph * Math.PI * 2);     // yelp saws, wail rises and falls
      const doppler = 1.03 - 0.06 * (1 / (1 + Math.exp(-(tt - dur * 0.5) * 0.8)));   // pitch falls as it passes
      curve[i] = (lo + (hi - lo) * sweep) * doppler;
    }
    const g = ctx.createGain();
    const peak = HUM * db(rand(-6, -3)) * 0.30;   // far, but clearly there
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + dur * 0.4);
    g.gain.linearRampToValueAtTime(peak * 0.8, now + dur * 0.6);
    g.gain.linearRampToValueAtTime(0.0001, now + dur);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 300;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 2400;
    const pan = ctx.createStereoPanner();
    const dir = Math.random() < 0.5 ? -1 : 1;
    pan.pan.setValueAtTime(-0.6 * dir, now);
    pan.pan.linearRampToValueAtTime(0.6 * dir, now + dur);
    g.connect(hp).connect(lp).connect(pan);
    pan.connect(farBus);
    pan.connect(farVerb);
    for (const [type, mix] of [["triangle", 1.0], ["square", 0.22]] as [OscillatorType, number][]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueCurveAtTime(curve, now, dur);
      const m = ctx.createGain();
      m.gain.value = mix;
      o.connect(m).connect(g);
      o.start(now);
      o.stop(now + dur + 0.1);
    }
    later(rand(40000, 90000) * (1.5 - 0.7 * busy), ambulance);
  };

  // ---- a voice: a pitched source shaped by vowel formants, syllable by syllable
  const vowels = [[730, 1090], [270, 2290], [530, 1840], [570, 840], [300, 870], [660, 1720], [490, 1350]];
  const speak = (f0: number, pan: StereoPannerNode, startAt: number, endAt: number) => {
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = f0;
    const breath = ctx.createBufferSource();
    breath.buffer = white;
    breath.loop = true;
    const breathG = ctx.createGain();
    breathG.gain.value = 0.25;
    const f1 = ctx.createBiquadFilter();
    f1.type = "bandpass";
    f1.Q.value = 7;
    const f2 = ctx.createBiquadFilter();
    f2.type = "bandpass";
    f2.Q.value = 9;
    const g = ctx.createGain();
    g.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 3200;                                      // unintelligible
    o.connect(f1);
    o.connect(f2);
    breath.connect(breathG);
    breathG.connect(f1);
    breathG.connect(f2);
    f1.connect(g);
    f2.connect(g);
    g.connect(lp).connect(pan);
    o.start(startAt);
    breath.start(startAt, Math.random() * 3);
    o.stop(endAt + 0.2);
    breath.stop(endAt + 0.2);
    const peak = HUM * db(rand(-16, -12)) * 2.2;
    let t = startAt;
    while (t < endAt) {
      // a phrase: 3 to 6 syllables a second, pitch rising then falling
      const sylls = Math.floor(rand(4, 12));
      const rate = rand(3, 6);
      const laugh = Math.random() < 0.08;
      for (let i = 0; i < sylls && t < endAt; i++) {
        const v = vowels[Math.floor(Math.random() * vowels.length)];
        const contour = laugh ? 1.35 - 0.04 * i : 1 + 0.12 * Math.sin((i / Math.max(sylls - 1, 1)) * Math.PI) - 0.06 * (i / sylls);
        o.frequency.setTargetAtTime(f0 * contour, t, 0.03);
        f1.frequency.setTargetAtTime(v[0], t, 0.02);
        f2.frequency.setTargetAtTime(v[1], t, 0.02);
        const syl = 1 / rate;
        const vol = peak * rand(0.6, 1.0) * (laugh ? 0.7 : 1);
        g.gain.setTargetAtTime(vol, t, 0.015);
        g.gain.setTargetAtTime(vol * 0.15, t + syl * 0.65, 0.025);
        t += syl;
      }
      g.gain.setTargetAtTime(0, t, 0.04);
      t += rand(0.4, 1.4);                                            // a pause between phrases
    }
  };

  // ---- passers-by, on our side of the river: steps heel then toe, sometimes talking
  const passerBy = () => {
    if (!alive) return;
    const start = ctx.currentTime + 0.05;
    const walk = rand(6, 8);
    const pan = ctx.createStereoPanner();
    const dir = Math.random() < 0.5 ? -1 : 1;
    pan.pan.setValueAtTime(-0.9 * dir, start);
    pan.pan.linearRampToValueAtTime(0.9 * dir, start + walk);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 120;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 5000;
    pan.connect(hp).connect(lp).connect(nearBus);
    const cadence = rand(1.8, 2.0);                                   // steps a second
    const n = Math.min(14, Math.max(8, Math.floor(walk * cadence)));
    const heels = Math.random() < 0.35;
    for (let i = 0; i < n; i++) {
      const left = i % 2 === 0;
      const t0 = start + (i * walk) / n + rand(-0.02, 0.02);         // ±20 ms jitter, never metronomic
      const near = Math.sin(((i + 0.5) / n) * Math.PI);               // loudest as they pass in front
      const stepVol = HUM * db(rand(-12, -9)) * db(rand(-2, 2)) * (0.3 + 0.7 * near) * 2.0;
      for (const [offset, freq, decay, amt] of [
        [0, heels ? 3000 : 1100, heels ? 0.04 : 0.06, 1.0],             // heel
        [rand(0.03, 0.05), heels ? 2200 : 800, 0.05, 0.6],              // then toe
      ] as [number, number, number, number][]) {
        const src = ctx.createBufferSource();
        src.buffer = white;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = freq * (left ? 1.0 : 1.08);               // left and right feet differ a little
        bp.Q.value = heels ? 3 : 1.3;
        const g = ctx.createGain();
        const at = t0 + offset;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(stepVol * amt, at + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
        src.connect(bp).connect(g).connect(pan);
        src.start(at, Math.random() * 3, decay + 0.05);
      }
    }
    // about one in three is talking: one or two speakers, clearly different voices
    if (Math.random() < 0.34) {
      speak(rand(110, 130), pan, start + rand(0.3, 1.0), start + walk - 0.4);
      if (Math.random() < 0.5) speak(rand(195, 225), pan, start + rand(0.8, 1.8), start + walk - 0.2);
    }
    later(rand(30000, 70000) * (1.6 - 0.9 * busy), passerBy);
  };

  later(rand(300, 1500), car);
  later(rand(4000, 9000), car);
  later(rand(1500, 4000), horns);
  later(rand(8000, 15000), ambulance);
  later(rand(6000, 14000), passerBy);

  return {
    stop: () => {
      alive = false;
      timers.forEach((id) => window.clearTimeout(id));
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
    },
    setBusy: (b: number) => {
      busy = Math.min(1, Math.max(0, b));
      humGain.gain.setTargetAtTime(HUM * db(2.5 * busy), ctx.currentTime, 2.5);   // smoothed over a few seconds
    },
    // fade out over about 400 ms when the tab is hidden, back in on return
    pause: () => {
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12);
      window.setTimeout(() => { if (ctx.state === "running") ctx.suspend(); }, 450);
    },
    resume: () => {
      ctx.resume().then(() => {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), ctx.currentTime);
        master.gain.exponentialRampToValueAtTime(0.40, ctx.currentTime + 1.5);
      });
    },
  };
}
