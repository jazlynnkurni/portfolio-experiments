import * as THREE from "three";

/**
 * Procedural, tileable surface maps. Everything is generated at runtime from
 * periodic noise, so there are no image assets to ship.
 */

const SIZE = 256;

const h2 = (x: number, y: number, s: number) => {
  const h = Math.sin(x * 127.1 + y * 311.7 + s * 17.3) * 43758.5453;
  return h - Math.floor(h);
};
const sm = (t: number) => t * t * (3 - 2 * t);

/** periodic value noise on an integer lattice of size px by py */
const pnoise = (x: number, y: number, px: number, py: number, s = 0) => {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = sm(x - ix), fy = sm(y - iy);
  const w = (a: number, p: number) => ((a % p) + p) % p;
  const c = (dx: number, dy: number) => h2(w(ix + dx, px), w(iy + dy, py), s);
  const a = c(0, 0) + (c(1, 0) - c(0, 0)) * fx;
  const b = c(0, 1) + (c(1, 1) - c(0, 1)) * fx;
  return a + (b - a) * fy;
};

/** periodic fbm; u,v in 0..1, base frequencies fx, fy (integers) */
const pfbm = (u: number, v: number, fx: number, fy: number, oct = 4, s = 0) => {
  let sum = 0, amp = 0.5, n = 0;
  for (let i = 0; i < oct; i++) {
    const m = 1 << i;
    sum += amp * pnoise(u * fx * m, v * fy * m, fx * m, fy * m, s + i);
    n += amp;
    amp *= 0.5;
  }
  return sum / n;
};

/** periodic worley F1 distance; cells per side n */
const worley = (u: number, v: number, n: number, s = 0) => {
  const x = u * n, y = v * n;
  const ix = Math.floor(x), iy = Math.floor(y);
  let best = 9;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx, cy = iy + dy;
      const wx = ((cx % n) + n) % n, wy = ((cy % n) + n) % n;
      const px = cx + h2(wx, wy, s), py = cy + h2(wy, wx, s + 3);
      const d = Math.hypot(px - x, py - y);
      if (d < best) best = d;
    }
  return best;
};

type HeightFn = (u: number, v: number) => number;
type ColorFn = (u: number, v: number) => [number, number, number];

const finish = (tex: THREE.Texture, srgb: boolean) => {
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
};

function normalFromHeight(fn: HeightFn, strength: number): THREE.DataTexture {
  const h = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) h[y * SIZE + x] = fn(x / SIZE, y / SIZE);
  const data = new Uint8Array(SIZE * SIZE * 4);
  const at = (x: number, y: number) => h[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const dy = (at(x, y - 1) - at(x, y + 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * SIZE + x) * 4;
      data[i] = ((dx / l) * 0.5 + 0.5) * 255;
      data[i + 1] = ((dy / l) * 0.5 + 0.5) * 255;
      data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  return finish(new THREE.DataTexture(data, SIZE, SIZE), false) as THREE.DataTexture;
}

function colorMap(fn: ColorFn): THREE.DataTexture {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const [r, g, b] = fn(x / SIZE, y / SIZE);
      const i = (y * SIZE + x) * 4;
      data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
    }
  return finish(new THREE.DataTexture(data, SIZE, SIZE), true) as THREE.DataTexture;
}

function grayMap(fn: HeightFn): THREE.DataTexture {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const g = Math.max(0, Math.min(255, fn(x / SIZE, y / SIZE) * 255));
      const i = (y * SIZE + x) * 4;
      data[i] = g; data[i + 1] = g; data[i + 2] = g; data[i + 3] = 255;
    }
  return finish(new THREE.DataTexture(data, SIZE, SIZE), false) as THREE.DataTexture;
}

const hex = (c: string): [number, number, number] => {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix3 = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [
  a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t,
];

/* ------------------------------------------------------------------ */

const cache = new Map<string, THREE.Texture>();
const once = (key: string, make: () => THREE.Texture) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key)!;
};

export const TEX = {
  /** woven fabric: threads over and under, with fibres */
  weave: () =>
    once("weave", () =>
      normalFromHeight((u, v) => {
        const N = 16;
        const iu = Math.floor(u * N), iv = Math.floor(v * N);
        const fu = u * N - iu, fv = v * N - iv;
        const over = (iu + iv) % 2 === 0;
        const t = over ? Math.sin(Math.PI * fu) * (0.75 + 0.25 * Math.sin(Math.PI * fv)) : Math.sin(Math.PI * fv) * (0.75 + 0.25 * Math.sin(Math.PI * fu));
        return t * 0.8 + pfbm(u, v, 64, 8, 2, 4) * 0.35;
      }, 3.2),
    ),
  /** plush pile: dense, slightly combed fibres */
  pile: () =>
    once("pile", () =>
      normalFromHeight((u, v) => pfbm(u, v, 96, 32, 3, 9) * 0.8 + pfbm(u, v, 16, 16, 2, 2) * 0.4, 5),
    ),
  /** synthetic fur: longer, streakier */
  fur: () =>
    once("fur", () => normalFromHeight((u, v) => pfbm(u, v, 128, 12, 3, 21) + pfbm(u, v, 24, 24, 2, 5) * 0.5, 7)),
  /** brushed metal: fine lines running along the stroke */
  brushed: () =>
    once("brushed", () => grayMap((u, v) => 0.22 + 0.2 * pfbm(u, v, 2, 128, 3, 7) + 0.08 * pfbm(u, v, 8, 8, 2, 1))),
  /** ceramic: kiln ripple and pinholes */
  ceramicN: () =>
    once("ceramicN", () =>
      normalFromHeight((u, v) => pfbm(u, v, 6, 6, 4, 3) * 0.6 - (worley(u, v, 40, 2) < 0.06 ? 0.25 : 0), 1.6),
    ),
  ceramicC: () =>
    once("ceramicC", () => {
      const base = hex("#EFE8DB"), speck = hex("#4A3A2C"), rust = hex("#A0663A");
      return colorMap((u, v) => {
        const tone = pfbm(u, v, 4, 4, 3, 11);
        let c = mix3(base, hex("#E4D9C6"), tone * 0.6);
        const w1 = worley(u, v, 34, 5), w2 = worley(u, v, 22, 8);
        if (w1 < 0.07) c = mix3(c, speck, 0.85);
        else if (w2 < 0.055) c = mix3(c, rust, 0.7);
        return c;
      });
    }),
  /** clay: thumb-pressed, matte */
  clayN: () => once("clayN", () => normalFromHeight((u, v) => pfbm(u, v, 5, 5, 4, 13) + pfbm(u, v, 48, 48, 2, 6) * 0.12, 2.6)),
  /** stone: granular */
  stoneN: () => once("stoneN", () => normalFromHeight((u, v) => pfbm(u, v, 8, 8, 5, 17) * 0.8 + worley(u, v, 30, 4) * 0.3, 2.8)),
  stoneC: () =>
    once("stoneC", () => {
      const base = hex("#A8A39A");
      return colorMap((u, v) => {
        let c = mix3(base, hex("#8E887F"), pfbm(u, v, 6, 6, 4, 23));
        if (worley(u, v, 48, 9) < 0.09) c = mix3(c, hex("#2E2B28"), 0.8);
        else if (worley(u, v, 36, 12) < 0.08) c = mix3(c, hex("#E9E4DA"), 0.85);
        else if (worley(u, v, 20, 15) < 0.07) c = mix3(c, hex("#B98C7A"), 0.6);
        return c;
      });
    }),
  /** wood: grain runs along the stroke */
  woodC: () =>
    once("woodC", () => {
      const light = hex("#D3A26C"), dark = hex("#9A6233");
      return colorMap((u, v) => {
        const g = v * 10 + pfbm(u, v, 3, 2, 4, 31) * 2.2;
        const ring = Math.pow(0.5 + 0.5 * Math.sin(g * Math.PI * 2), 3);
        return mix3(light, dark, ring * 0.75 + pfbm(u, v, 2, 64, 2, 3) * 0.25);
      });
    }),
  woodN: () =>
    once("woodN", () => normalFromHeight((u, v) => pfbm(u, v, 2, 96, 3, 41) * 0.5 + 0.5 * Math.pow(0.5 + 0.5 * Math.sin((v * 10 + pfbm(u, v, 3, 2, 4, 31) * 2.2) * Math.PI * 2), 3), 1.4)),
  /** foam: open pores */
  foamN: () => once("foamN", () => normalFromHeight((u, v) => Math.min(1, worley(u, v, 18, 3) * 1.8) * 0.7 + Math.min(1, worley(u, v, 44, 7) * 1.8) * 0.3, 4.5)),
  foamC: () =>
    once("foamC", () => {
      const base = hex("#EBD58E"), pore = hex("#B69A4C");
      return colorMap((u, v) => {
        const w = Math.min(1, worley(u, v, 18, 3) * 2.2) * 0.7 + Math.min(1, worley(u, v, 44, 7) * 2.2) * 0.3;
        return mix3(pore, base, Math.pow(w, 0.6));
      });
    }),
  /** twisted wire filaments */
  twist: () =>
    once("twist", () => normalFromHeight((u, v) => Math.pow(Math.abs(Math.sin(Math.PI * (u * 8 + v * 4))), 0.6) + pfbm(u, v, 4, 64, 2, 2) * 0.2, 2.2)),
  /** rubber: faint moulding grain */
  rubberN: () => once("rubberN", () => normalFromHeight((u, v) => pfbm(u, v, 64, 64, 2, 51), 0.6)),
};
