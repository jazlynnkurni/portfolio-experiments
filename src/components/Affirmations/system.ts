"use client";

/*
 * Reads the role tokens in system.css for the parts CSS cannot style: the
 * WebGL scene, the baked canvas textures and the rAF tweens. One source of
 * truth; nothing here holds a value of its own.
 */

export type Token = `--aff-${string}`;

const cache = new Map<Token, string>();

/** a token's computed value, var() references resolved */
export function token(name: Token): string {
  const hit = cache.get(name);
  if (hit) return hit;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (!v) throw new Error(`system.css is missing ${name}`);
  cache.set(name, v);
  return v;
}

/** a length, angle, ratio or opacity token as a plain number (px, deg, ms) */
export const num = (name: Token) => parseFloat(token(name));

/** a duration token in ms */
export const ms = (name: Token) => {
  const v = token(name);
  return v.endsWith("ms") ? parseFloat(v) : parseFloat(v) * 1000;
};

/** an angle token in radians */
export const rad = (name: Token) => (num(name) * Math.PI) / 180;

/** a hex colour token as 0..255 channels */
export function rgb(name: Token): [number, number, number] {
  const h = token(name).replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** a hex colour token at an alpha, for canvas */
export function rgba(name: Token, a: number) {
  const [r, g, b] = rgb(name);
  return `rgba(${r},${g},${b},${a})`;
}

/** a cubic-bezier() token as an easing function on 0..1 */
export function curve(name: Token) {
  const m = token(name).match(/cubic-bezier\(([^)]+)\)/);
  if (!m) throw new Error(`${name} is not a cubic-bezier`);
  const [x1, y1, x2, y2] = m[1].split(",").map(Number);
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let u = t;
    for (let i = 0; i < 8; i++) {
      const x = ((ax * u + bx) * u + cx) * u - t;
      const d = (3 * ax * u + 2 * bx) * u + cx;
      if (Math.abs(d) < 1e-6) break;
      u -= x / d;
    }
    u = Math.min(1, Math.max(0, u));
    return ((ay * u + by) * u + cy) * u;
  };
}

/** a role colour at an alpha, in CSS, for inline gradients */
export const mix = (name: Token, pct: number) => `color-mix(in srgb, var(${name}) ${pct}%, transparent)`;
